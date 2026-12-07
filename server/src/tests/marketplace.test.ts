import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest';
import request from 'supertest';
import { buildApp } from '../app';
import { env } from '../config/env';
import { prisma } from '../lib/prisma';

const app = buildApp();
const password = 'Passw0rd!1';
let ownerToken = '';
let installerId = '';

async function register(email: string, name = 'Marketplace User') {
  const response = await request(app).post('/api/auth/register').send({ name, email, password });
  return response.body.data.token as string;
}

beforeEach(async () => {
  await prisma.groupBuy.deleteMany({ where: { creator: { email: { endsWith: '@market-test.invalid' } } } });
  await prisma.installerProfile.deleteMany({ where: { name: 'Test Solar Installer' } });
  await prisma.user.deleteMany({ where: { email: { endsWith: '@market-test.invalid' } } });
  ownerToken = await register('creator@market-test.invalid', 'Group Creator');
  const profile = await prisma.installerProfile.create({
    data: {
      name: 'Test Solar Installer',
      description: 'A test installer profile for renewable rooftop systems.',
      city: 'Bengaluru',
      wards: JSON.stringify(['Ward 12']),
      services: JSON.stringify(['Rooftop solar']),
      verified: true,
    },
  });
  installerId = profile.id;
});

afterAll(async () => {
  await prisma.groupBuy.deleteMany({ where: { creator: { email: { endsWith: '@market-test.invalid' } } } });
  await prisma.installerProfile.deleteMany({ where: { name: 'Test Solar Installer' } });
  await prisma.user.deleteMany({ where: { email: { endsWith: '@market-test.invalid' } } });
  await prisma.$disconnect();
});

describe('marketplace API', () => {
  it('searches nearby solar businesses and returns genuine listing details without caching them', async () => {
    const originalKey = env.GOOGLE_MAPS_API_KEY;
    env.GOOGLE_MAPS_API_KEY = 'test-places-key';
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response(JSON.stringify({
      places: [{
        id: 'place-123',
        displayName: { text: 'Bengaluru Solar Works' },
        formattedAddress: 'Indiranagar, Bengaluru, Karnataka, India',
        location: { latitude: 12.98, longitude: 77.6 },
        rating: 4.7,
        userRatingCount: 34,
        businessStatus: 'OPERATIONAL',
        nationalPhoneNumber: '+91 98765 43210',
        websiteUri: 'https://example.invalid',
        googleMapsUri: 'https://maps.google.com/?cid=123',
        primaryTypeDisplayName: { text: 'Solar energy company' },
        priceRange: {
          startPrice: { currencyCode: 'INR', units: '50000' },
          endPrice: { currencyCode: 'INR', units: '100000' },
        },
        photos: [{
          name: 'places/place-123/photos/photo_1',
          authorAttributions: [{ displayName: 'Photo author', uri: 'https://example.invalid/author' }],
        }],
      }, {
        id: 'far-away-place',
        displayName: { text: 'Far Away Solar Company' },
        location: { latitude: 13.8, longitude: 77.6 },
      }],
    }), { status: 200, headers: { 'Content-Type': 'application/json' } }));
    try {
      const response = await request(app)
        .get('/api/marketplace/nearby?lat=12.9716&lng=77.5946&radiusKm=10');

      expect(response.status).toBe(200);
      expect(response.headers['cache-control']).toBe('no-store');
      expect(response.body.data.installers[0]).toMatchObject({
        id: 'place-123',
        name: 'Bengaluru Solar Works',
        address: 'Indiranagar, Bengaluru, Karnataka, India',
        rating: 4.7,
        reviewCount: 34,
        phone: '+91 98765 43210',
        website: 'https://example.invalid',
        category: 'Solar energy company',
        priceRange: { start: 50000, end: 100000, currencyCode: 'INR' },
        photoUrl: '/api/marketplace/place-photo?name=places%2Fplace-123%2Fphotos%2Fphoto_1&maxWidthPx=640',
        photoAttributions: [{ name: 'Photo author', uri: 'https://example.invalid/author' }],
      });
      expect(response.body.data.installers[0].distanceKm).toBeGreaterThan(0);
      expect(response.body.data.installers).toHaveLength(1);
      const [url, options] = fetchMock.mock.calls[0];
      expect(String(url)).toBe('https://places.googleapis.com/v1/places:searchText');
      expect(new Headers(options?.headers).get('X-Goog-Api-Key')).toBe('test-places-key');
      expect(new Headers(options?.headers).get('X-Goog-FieldMask')).toContain('places.photos');
      expect(JSON.parse(String(options?.body))).toMatchObject({
        textQuery: 'solar panel installation companies',
        maxResultCount: 20,
        locationBias: { circle: { radius: 10000 } },
      });
    } finally {
      fetchMock.mockRestore();
      env.GOOGLE_MAPS_API_KEY = originalKey;
    }
  });

  it('retrieves all available result pages, up to Google Places’ 60-result limit', async () => {
    const originalKey = env.GOOGLE_MAPS_API_KEY;
    env.GOOGLE_MAPS_API_KEY = 'test-places-key';
    const page = (id: string, nextPageToken?: string) => new Response(JSON.stringify({
      places: [{
        id,
        displayName: { text: `Solar business ${id}` },
        location: { latitude: 12.98, longitude: 77.6 },
      }],
      ...(nextPageToken ? { nextPageToken } : {}),
    }), { status: 200, headers: { 'Content-Type': 'application/json' } });
    const fetchMock = vi.spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(page('page-1', 'token-2'))
      .mockResolvedValueOnce(page('page-2', 'token-3'))
      .mockResolvedValueOnce(page('page-3'));
    try {
      const response = await request(app).get('/api/marketplace/nearby?lat=12.9716&lng=77.5946&radiusKm=10');

      expect(response.status).toBe(200);
      expect(response.body.data.installers).toHaveLength(3);
      expect(fetchMock).toHaveBeenCalledTimes(3);
      expect(JSON.parse(String(fetchMock.mock.calls[1][1]?.body))).toMatchObject({ pageToken: 'token-2' });
      expect(JSON.parse(String(fetchMock.mock.calls[2][1]?.body))).toMatchObject({ pageToken: 'token-3' });
    } finally {
      fetchMock.mockRestore();
      env.GOOGLE_MAPS_API_KEY = originalKey;
    }
  });

  it('proxies validated Places photos without caching or exposing the API key', async () => {
    const originalKey = env.GOOGLE_MAPS_API_KEY;
    env.GOOGLE_MAPS_API_KEY = 'test-places-key';
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response(new Uint8Array([1, 2, 3]), {
      status: 200,
      headers: { 'Content-Type': 'image/jpeg' },
    }));
    try {
      const response = await request(app)
        .get('/api/marketplace/place-photo?name=places%2Fplace-123%2Fphotos%2Fphoto_1&maxWidthPx=320');

      expect(response.status).toBe(200);
      expect(response.headers['content-type']).toContain('image/jpeg');
      expect(response.headers['cache-control']).toBe('no-store');
      expect(response.body).toEqual(Buffer.from([1, 2, 3]));
      const [url] = fetchMock.mock.calls[0];
      expect(String(url)).toContain('https://places.googleapis.com/v1/places/place-123/photos/photo_1/media?');
      expect(String(url)).toContain('maxWidthPx=320');
      expect(String(url)).toContain('key=test-places-key');
    } finally {
      fetchMock.mockRestore();
      env.GOOGLE_MAPS_API_KEY = originalKey;
    }
  });

  it('reports a clear setup error when Places API is not configured', async () => {
    const originalKey = env.GOOGLE_MAPS_API_KEY;
    env.GOOGLE_MAPS_API_KEY = '';
    try {
      const response = await request(app)
        .get('/api/marketplace/nearby?lat=12.9716&lng=77.5946');

      expect(response.status).toBe(501);
      expect(response.body.error.message).toContain('GOOGLE_MAPS_API_KEY');
    } finally {
      env.GOOGLE_MAPS_API_KEY = originalKey;
    }
  });

  it('returns a validated Gemini budget breakdown for a selected Bengaluru location', async () => {
    const originalKey = env.GEMINI_API_KEY;
    env.GEMINI_API_KEY = 'test-gemini-key';
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response(JSON.stringify({
      candidates: [{ content: { parts: [{ text: JSON.stringify({
        costPerKwInr: { min: 50000, max: 75000 },
        components: [
          { name: 'solar_modules', shareMinPct: 40, shareMaxPct: 40, details: 'Modules convert sunlight into electricity.' },
          { name: 'inverter', shareMinPct: 20, shareMaxPct: 20, details: 'The inverter converts panel output for household use.' },
          { name: 'mounting_structure', shareMinPct: 15, shareMaxPct: 15, details: 'Mounting structure secures panels to the roof.' },
          { name: 'electrical_and_protection', shareMinPct: 10, shareMaxPct: 10, details: 'Cabling and protection equipment connect the system safely.' },
          { name: 'installation_and_commissioning', shareMinPct: 15, shareMaxPct: 15, details: 'Installation includes commissioning and handover.' },
        ],
        locationFactors: ['Roof access can change installation effort.', 'A site survey should check shade and structural condition.'],
        quoteChecklist: ['Ask for an itemized written quote.', 'Confirm warranty coverage.', 'Check commissioning and service terms.'],
      }) }] } }],
    }), { status: 200, headers: { 'Content-Type': 'application/json' } }));
    try {
      const response = await request(app)
        .post('/api/marketplace/solar-guidance')
        .send({
          consent: true,
          city: 'Bengaluru',
          ward: 'Indiranagar',
          capacityKw: 3,
          grossCostInr: 200000,
          centralAssistanceInr: 78000,
        });

      expect(response.status).toBe(200);
      expect(response.body.data).toMatchObject({
        city: 'Bengaluru',
        ward: 'Indiranagar',
        capacityKw: 3,
        costPerKwInr: { min: 50000, max: 75000 },
        grossCostInr: { min: 150000, max: 225000 },
        netCostAfterAssistanceInr: { min: 72000, max: 147000 },
      });
      expect(response.body.data.components[0].costInr).toEqual({ min: 60000, max: 90000 });
      const requestBody = JSON.parse(String(fetchMock.mock.calls[0]?.[1]?.body)) as {
        contents: { parts: { text?: string }[] }[];
      };
      expect(requestBody.contents[0].parts[0].text).toContain('Indiranagar, Bengaluru');
      expect(requestBody.contents[0].parts[0].text).not.toContain('address');
    } finally {
      fetchMock.mockRestore();
      env.GEMINI_API_KEY = originalKey;
    }
  });

  it('lists installers with aggregated ratings and lets a user update their own review', async () => {
    const unauthenticated = await request(app).post(`/api/marketplace/installers/${installerId}/reviews`).send({ rating: 5 });
    expect(unauthenticated.status).toBe(401);
    const first = await request(app)
      .post(`/api/marketplace/installers/${installerId}/reviews`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ rating: 4, comment: 'Clear installation estimate.' });
    expect(first.status).toBe(201);
    const updated = await request(app)
      .post(`/api/marketplace/installers/${installerId}/reviews`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ rating: 5, comment: 'Updated after follow-up.' });
    expect(updated.status).toBe(201);

    const listing = await request(app).get('/api/marketplace/installers?city=Bengaluru&ward=Ward%2012');
    expect(listing.status).toBe(200);
    expect(listing.body.data.installers[0]).toMatchObject({
      id: installerId,
      averageRating: 5,
      reviewCount: 1,
      wards: ['Ward 12'],
      services: ['Rooftop solar'],
    });
    expect(JSON.stringify(listing.body)).not.toContain('@market-test.invalid');
  });

  it('creates a group buy and unlocks its discount at exactly ten households', async () => {
    const created = await request(app)
      .post('/api/marketplace/group-buys')
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({
        title: 'Ward 12 rooftop solar group',
        description: 'Coordinate local assessments and negotiate a shared installation discount.',
        city: 'Bengaluru',
        ward: 'Ward 12',
        installerId,
      });
    expect(created.status).toBe(201);
    const id = created.body.data.groupBuy.id as string;
    expect(created.body.data).toMatchObject({ participantCount: 1, discountUnlocked: false });

    for (let index = 1; index < 10; index += 1) {
      const token = await register(`buyer${index}@market-test.invalid`, `Buyer ${index}`);
      const joined = await request(app)
        .post(`/api/marketplace/group-buys/${id}/join`)
        .set('Authorization', `Bearer ${token}`)
        .send();
      expect(joined.status).toBe(200);
      if (index < 9) expect(joined.body.data.discountUnlocked).toBe(false);
    }

    const group = await prisma.groupBuy.findUniqueOrThrow({ where: { id } });
    expect(group.status).toBe('UNLOCKED');
    expect(await prisma.groupBuyParticipant.count({ where: { groupBuyId: id } })).toBe(10);
    const listed = await request(app).get('/api/marketplace/group-buys');
    expect(listed.body.data.groupBuys[0]).toMatchObject({ participantCount: 10, discountUnlocked: true });

    const extraToken = await register('buyer-extra@market-test.invalid');
    const extra = await request(app)
      .post(`/api/marketplace/group-buys/${id}/join`)
      .set('Authorization', `Bearer ${extraToken}`)
      .send();
    expect(extra.status).toBe(409);
  });
});
