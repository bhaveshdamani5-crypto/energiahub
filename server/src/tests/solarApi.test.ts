import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import request from 'supertest';
import { buildApp } from '../app';
import { env } from '../config/env';
import { prisma } from '../lib/prisma';

const app = buildApp();
const password = 'Passw0rd!1';
const originalGoogleMapsApiKey = env.GOOGLE_MAPS_API_KEY;
const originalGeminiApiKey = env.GEMINI_API_KEY;
const solarInput = { lat: 12.9716, lng: 77.5946, roofAreaM2: 100, monthlyConsumptionKwh: 500 };
const geminiEstimateInput = {
  consent: true,
  roofAreaM2: 100,
  peakSunHours: 5.2,
  monthlyConsumptionKwh: 500,
  tariffInrPerKwh: 8,
  costPerKwInr: 60000,
  areaPerKwM2: 10,
  usableRoofFraction: 0.7,
  performanceRatio: 0.75,
  daysPerMonth: 30,
  subsidyEnabled: true,
  subsidyFirst2KwInrPerKw: 30000,
  subsidy3rdKwInr: 18000,
  subsidyMaxInr: 78000,
};
let owner: { token: string };
let other: { token: string };

function nasaResponse(peakSunHours: number) {
  return new Response(JSON.stringify({
    properties: { parameter: { ALLSKY_SFC_SW_DWN: { ANN: peakSunHours } } },
  }), { status: 200, headers: { 'Content-Type': 'application/json' } });
}

async function register(email: string) {
  const response = await request(app).post('/api/auth/register').send({
    name: 'Solar Tester',
    email,
    password,
  });
  return response.body.data.token as string;
}

beforeEach(async () => {
  await prisma.solarAssessment.deleteMany();
  await prisma.user.deleteMany({ where: { email: { endsWith: '@solar-test.invalid' } } });
  owner = { token: await register('solar-owner@solar-test.invalid') };
  other = { token: await register('solar-other@solar-test.invalid') };
});

afterEach(() => {
  env.GOOGLE_MAPS_API_KEY = originalGoogleMapsApiKey;
  env.GEMINI_API_KEY = originalGeminiApiKey;
  vi.restoreAllMocks();
});

afterAll(async () => {
  await prisma.solarAssessment.deleteMany();
  await prisma.user.deleteMany({ where: { email: { endsWith: '@solar-test.invalid' } } });
  await prisma.$disconnect();
});

describe('solar estimate and saved assessment API', () => {
  it('returns a solar estimate with its assumptions', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(nasaResponse(5.2));
    const response = await request(app).post('/api/solar/estimate').send(solarInput);
    expect(response.status).toBe(200);
    expect(response.body.data.sunHoursSource).toBe('NASA_POWER');
    expect(response.body.data.result).toMatchObject({
      usableAreaM2: 70,
      recommendedCapacityKw: 4.27,
      monthlyGenerationKwh: 499.5,
      subsidyInr: 78000,
    });
    expect(response.body.data.assumptions).toMatchObject({
      projectionYears: 25,
      peakSunHours: 5.2,
      performanceRatio: 0.75,
    });
  });

  it('uses the selected PM Surya Ghar CFA tier and rejects missing monthly usage', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(nasaResponse(5.2));
    const response = await request(app).post('/api/solar/estimate').send({
      ...solarInput,
      stateCategory: 'SPECIAL',
    });
    expect(response.status).toBe(200);
    expect(response.body.data.result).toMatchObject({
      recommendedCapacityKw: 4.27,
      grossCostInr: 213500,
      subsidyInr: 85800,
      netCostInr: 127700,
    });
    expect(response.body.data.assumptions).toMatchObject({
      stateCategory: 'SPECIAL',
      subsidyFirst2KwInrPerKw: 33000,
      subsidy3rdKwInr: 19800,
      subsidyMaxInr: 85800,
    });
    const missingConsumption = await request(app).post('/api/solar/estimate').send({
      lat: solarInput.lat,
      lng: solarInput.lng,
      roofAreaM2: solarInput.roofAreaM2,
    });
    expect(missingConsumption.status).toBe(400);
  });

  it('validates estimate input and falls back when NASA is unavailable', async () => {
    const invalid = await request(app).post('/api/solar/estimate').send({ ...solarInput, roofAreaM2: 0 });
    expect(invalid.status).toBe(400);
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response('unavailable', { status: 503 }));
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const response = await request(app).post('/api/solar/estimate').send({ ...solarInput, lat: 31.2 });
    expect(response.status).toBe(200);
    expect(response.body.data).toMatchObject({ peakSunHours: 5, sunHoursSource: 'FALLBACK' });
  });

  it('requires explicit consent and a configured Gemini key for experimental estimates', async () => {
    env.GEMINI_API_KEY = '';
    const fetch = vi.spyOn(globalThis, 'fetch');
    const noConsent = await request(app).post('/api/solar/gemini-estimate').send({ ...geminiEstimateInput, consent: false });
    expect(noConsent.status).toBe(400);
    expect(fetch).not.toHaveBeenCalled();

    const noKey = await request(app).post('/api/solar/gemini-estimate').send(geminiEstimateInput);
    expect(noKey.status).toBe(501);
    expect(fetch).not.toHaveBeenCalled();
  });

  it('returns a validated Gemini estimate without sending the precise location', async () => {
    env.GEMINI_API_KEY = 'test-gemini-key';
    const fetch = vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response(JSON.stringify({
      candidates: [{
        content: {
          parts: [{
            text: JSON.stringify({
              recommendedCapacityKw: 4.27,
              monthlyGenerationKwh: 499.59,
              monthlySavingsInr: 3996.72,
              netCostInr: 178200,
              paybackYears: 3.71,
            }),
          }],
        },
      }],
    }), { status: 200, headers: { 'Content-Type': 'application/json' } }));

    const response = await request(app).post('/api/solar/gemini-estimate').send(geminiEstimateInput);

    expect(response.status).toBe(200);
    expect(response.body.data).toEqual({
      recommendedCapacityKw: 4.27,
      monthlyGenerationKwh: 499.59,
      monthlySavingsInr: 3996.72,
      netCostInr: 178200,
      paybackYears: 3.71,
    });
    const requestBody = JSON.parse(String(fetch.mock.calls[0]?.[1]?.body));
    const prompt = requestBody.contents[0].parts[0].text as string;
    expect(prompt).not.toContain(String(solarInput.lat));
    expect(prompt).not.toContain(String(solarInput.lng));
    expect(requestBody.generationConfig.responseMimeType).toBe('application/json');
    expect(await request(app).post('/api/solar/gemini-estimate').send({ ...geminiEstimateInput, lat: solarInput.lat })).toMatchObject({ status: 400 });
  });

  it('rejects Gemini output outside the physical estimate bounds', async () => {
    env.GEMINI_API_KEY = 'test-gemini-key';
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response(JSON.stringify({
      candidates: [{
        content: {
          parts: [{
            text: JSON.stringify({
              recommendedCapacityKw: 999,
              monthlyGenerationKwh: 100000,
              monthlySavingsInr: 1000000,
              netCostInr: 0,
              paybackYears: 0,
            }),
          }],
        },
      }],
    }), { status: 200, headers: { 'Content-Type': 'application/json' } }));

    const response = await request(app).post('/api/solar/gemini-estimate').send(geminiEstimateInput);

    expect(response.status).toBe(502);
    expect(response.body.error.code).toBe('UPSTREAM_ERROR');
    expect(response.body.error.message).toContain('out-of-range');
  });

  it('requires login to save and limits assessments to their owner', async () => {
    const unauthorized = await request(app).post('/api/solar/assessments').send(solarInput);
    expect(unauthorized.status).toBe(401);
    const unauthorizedList = await request(app).get('/api/solar/assessments');
    expect(unauthorizedList.status).toBe(401);

    vi.spyOn(globalThis, 'fetch').mockResolvedValue(nasaResponse(5.2));
    const saved = await request(app)
      .post('/api/solar/assessments')
      .set('Authorization', `Bearer ${owner.token}`)
      .send({ ...solarInput, label: 'Home roof', polygon: [[12.97, 77.59], [12.971, 77.59], [12.971, 77.591]] });
    expect(saved.status).toBe(201);
    expect(saved.body.data.assessment.label).toBe('Home roof');
    expect(saved.body.data.assessment.polygon).toHaveLength(3);
    expect(saved.body.data.pointsEarned).toBe(15);
    const ownerRecord = await prisma.user.findUniqueOrThrow({ where: { email: 'solar-owner@solar-test.invalid' } });
    expect(ownerRecord.points).toBe(15);
    expect(await prisma.badge.count({ where: { userId: ownerRecord.id, code: 'SOLAR_CHAMPION' } })).toBe(1);

    const id = saved.body.data.assessment.id as string;
    const deniedGet = await request(app)
      .get(`/api/solar/assessments/${id}`)
      .set('Authorization', `Bearer ${other.token}`);
    expect(deniedGet.status).toBe(404);
    const ownerGet = await request(app)
      .get(`/api/solar/assessments/${id}`)
      .set('Authorization', `Bearer ${owner.token}`);
    expect(ownerGet.status).toBe(200);
    expect(ownerGet.body.data.assessment.id).toBe(id);
    const deniedDelete = await request(app)
      .delete(`/api/solar/assessments/${id}`)
      .set('Authorization', `Bearer ${other.token}`);
    expect(deniedDelete.status).toBe(404);

    const list = await request(app)
      .get('/api/solar/assessments?page=1&pageSize=10')
      .set('Authorization', `Bearer ${owner.token}`);
    expect(list.status).toBe(200);
    expect(list.body.data).toMatchObject({ total: 1, page: 1, pageSize: 10 });
    expect(list.body.data.assessments[0].id).toBe(id);
    const deleted = await request(app)
      .delete(`/api/solar/assessments/${id}`)
      .set('Authorization', `Bearer ${owner.token}`);
    expect(deleted.status).toBe(200);
  });
});

describe('geocoding API', () => {
  it('returns normalized address search results', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response(JSON.stringify([
      { display_name: 'Indiranagar, Bengaluru, India', lat: '12.9784', lon: '77.6408' },
    ]), { status: 200, headers: { 'Content-Type': 'application/json' } }));
    const response = await request(app).get('/api/geo/search?q=Indiranagar%20Bengaluru');
    expect(response.status).toBe(200);
    expect(response.body.data).toEqual([
      { displayName: 'Indiranagar, Bengaluru, India', lat: 12.9784, lng: 77.6408 },
    ]);
    expect(String(vi.mocked(globalThis.fetch).mock.calls[0]?.[0])).not.toContain('countrycodes=in');
  });

  it('rejects short address searches', async () => {
    const response = await request(app).get('/api/geo/search?q=ab');
    expect(response.status).toBe(400);
  });

  it('returns reverse-geocoded address labels and location fields', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response(JSON.stringify({
      display_name: 'Indiranagar, Bengaluru, Karnataka, India',
      lat: '12.9784',
      lon: '77.6408',
      address: { city_district: 'Bengaluru East', suburb: 'Indiranagar', city: 'Bengaluru' },
    }), { status: 200, headers: { 'Content-Type': 'application/json' } }));
    const response = await request(app).get('/api/geo/reverse?lat=12.9784&lng=77.6408');
    expect(response.status).toBe(200);
    expect(response.body.data).toEqual({
      displayName: 'Indiranagar, Bengaluru, Karnataka, India',
      ward: 'Bengaluru East',
      suburb: 'Indiranagar',
      city: 'Bengaluru',
    });
  });

  it('uses the configured Google Geocoding API and searches worldwide', async () => {
    env.GOOGLE_MAPS_API_KEY = 'test-google-key';
    const fetch = vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response(JSON.stringify({
      status: 'OK',
      results: [{
        formatted_address: '1600 Amphitheatre Parkway, Mountain View, CA, USA',
        geometry: { location: { lat: 37.422, lng: -122.084 } },
      }],
    }), { status: 200, headers: { 'Content-Type': 'application/json' } }));
    const response = await request(app).get('/api/geo/search?q=1600%20Amphitheatre%20Parkway&near=bengaluru');
    expect(response.status).toBe(200);
    expect(response.body.data[0]).toMatchObject({
      displayName: '1600 Amphitheatre Parkway, Mountain View, CA, USA',
      lat: 37.422,
      lng: -122.084,
    });
    const requestUrl = new URL(String(fetch.mock.calls[0]?.[0]));
    expect(requestUrl.origin).toBe('https://maps.googleapis.com');
    expect(requestUrl.searchParams.get('address')).toBe('1600 Amphitheatre Parkway');
    expect(requestUrl.searchParams.get('region')).toBe('in');
    expect(requestUrl.searchParams.get('bounds')).toBe('12.55,77.15|13.3,78.1');
  });

  it('prioritizes Bengaluru results while searching an ambiguous local area', async () => {
    env.GOOGLE_MAPS_API_KEY = 'test-google-key';
    const fetch = vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response(JSON.stringify({
      status: 'OK',
      results: [
        {
          formatted_address: 'Indiranagar, Delhi, India',
          geometry: { location: { lat: 28.6139, lng: 77.209 } },
        },
        {
          formatted_address: 'Indiranagar, Bengaluru, Karnataka, India',
          geometry: { location: { lat: 12.9784, lng: 77.6408 } },
        },
      ],
    }), { status: 200, headers: { 'Content-Type': 'application/json' } }));

    const response = await request(app).get('/api/geo/search?q=Indiranagar&near=bengaluru');

    expect(response.status).toBe(200);
    expect(response.body.data[0]).toMatchObject({
      displayName: 'Indiranagar, Bengaluru, Karnataka, India',
      lat: 12.9784,
      lng: 77.6408,
    });
    expect(response.body.data[1].displayName).toBe('Indiranagar, Delhi, India');
    expect(String(fetch.mock.calls[0]?.[0])).toContain('maps.googleapis.com');
  });

  it('falls back to OpenStreetMap when Google geocoding is not configured correctly', async () => {
    env.GOOGLE_MAPS_API_KEY = 'test-google-key';
    const fetch = vi.spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(new Response(JSON.stringify({ status: 'REQUEST_DENIED', error_message: 'API not enabled', results: [] }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      }))
      .mockResolvedValueOnce(new Response(JSON.stringify([
        { display_name: 'Paris, France', lat: '48.8566', lon: '2.3522' },
      ]), { status: 200, headers: { 'Content-Type': 'application/json' } }));
    const response = await request(app).get('/api/geo/search?q=Paris%20France&near=bengaluru');
    expect(response.status).toBe(200);
    expect(response.body.data[0]).toMatchObject({ displayName: 'Paris, France', lat: 48.8566, lng: 2.3522 });
    expect(fetch).toHaveBeenCalledTimes(2);
    const osmUrl = new URL(String(fetch.mock.calls[1]?.[0]));
    expect(osmUrl.searchParams.get('viewbox')).toBe('77.15,13.3,78.1,12.55');
    expect(osmUrl.searchParams.get('bounded')).toBe('0');
  });

  it('uses the Photon geocoder if Nominatim is unavailable', async () => {
    const fetch = vi.spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(new Response('upstream unavailable', { status: 502 }))
      .mockResolvedValueOnce(new Response(JSON.stringify({
        features: [{
          geometry: { coordinates: [2.3522, 48.8566] },
          properties: { name: 'Paris', city: 'Paris', country: 'France' },
        }],
      }), { status: 200, headers: { 'Content-Type': 'application/json' } }));
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const response = await request(app).get('/api/geo/search?q=Paris%20Photon&near=bengaluru');
    expect(response.status).toBe(200);
    expect(response.body.data[0]).toMatchObject({ displayName: 'Paris, France', lat: 48.8566, lng: 2.3522 });
    const photonUrl = new URL(String(fetch.mock.calls[1]?.[0]));
    expect(photonUrl.origin).toBe('https://photon.komoot.io');
    expect(photonUrl.searchParams.get('lat')).toBe('12.9716');
    expect(photonUrl.searchParams.get('lon')).toBe('77.5946');
  });
});

describe('optional Google snapshot', () => {
  it('returns NOT_CONFIGURED without requiring a Google Maps key', async () => {
    const response = await request(app).get('/api/solar/static-map?lat=12.97&lng=77.59');
    expect(response.status).toBe(501);
    expect(response.body.error.code).toBe('NOT_CONFIGURED');
  });

  describe('OpenStreetMap building footprints', () => {
    it('selects a mapped building outline containing the requested pin', async () => {
      const fetch = vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response(JSON.stringify({
        elements: [{
          type: 'way',
          tags: { building: 'yes' },
          geometry: [
            { lat: 19.076, lon: 72.878 },
            { lat: 19.076, lon: 72.879 },
            { lat: 19.077, lon: 72.879 },
            { lat: 19.077, lon: 72.878 },
            { lat: 19.076, lon: 72.878 },
          ],
        }],
      }), { status: 200, headers: { 'Content-Type': 'application/json' } }));

      const response = await request(app).get('/api/solar/building-footprint?lat=19.0765&lng=72.8785');

      expect(response.status).toBe(200);
      expect(response.body.data).toEqual({
        available: true,
        polygon: [
          [19.076, 72.878],
          [19.076, 72.879],
          [19.077, 72.879],
          [19.077, 72.878],
        ],
      });
      expect(String(fetch.mock.calls[0]?.[0])).toBe('https://overpass-api.de/api/interpreter');
      expect(String(fetch.mock.calls[0]?.[1]?.body)).toContain('way%5B%22building%22%5D');
    });

    it('reports no coverage when no mapped building contains the pin', async () => {
      vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response(JSON.stringify({
        elements: [{
          type: 'way',
          tags: { building: 'yes' },
          geometry: [
            { lat: 18.5209, lon: 73.857 },
            { lat: 18.5209, lon: 73.8575 },
            { lat: 18.5213, lon: 73.8575 },
            { lat: 18.5213, lon: 73.857 },
            { lat: 18.5209, lon: 73.857 },
          ],
        }],
      }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      }));

      const response = await request(app).get('/api/solar/building-footprint?lat=18.5204&lng=73.8567');

      expect(response.status).toBe(200);
      expect(response.body.data).toEqual({ available: false, reason: 'NO_COVERAGE' });
    });
  });

  it('reports Google Solar roof area when imagery covers the pin', async () => {
    env.GOOGLE_MAPS_API_KEY = 'test-google-key';
    const fetch = vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response(JSON.stringify({
      center: { latitude: 12.9716, longitude: 77.5946 },
      imageryDate: { year: 2025, month: 4, day: 18 },
      imageryQuality: 'HIGH',
      solarPotential: { wholeRoofStats: { areaMeters2: 118.42 } },
    }), { status: 200, headers: { 'Content-Type': 'application/json' } }));
    const response = await request(app).get('/api/solar/roof-area?lat=12.9716&lng=77.5946');
    expect(response.status).toBe(200);
    expect(response.body.data).toMatchObject({
      available: true,
      roofAreaM2: 118.42,
      imageryQuality: 'HIGH',
      imageryDate: '2025-04-18',
    });
    const requestUrl = new URL(String(fetch.mock.calls[0]?.[0]));
    expect(requestUrl.origin).toBe('https://solar.googleapis.com');
    expect(requestUrl.searchParams.get('requiredQuality')).toBe('LOW');
  });

  it('explains when satellite roof imagery does not cover the pin', async () => {
    env.GOOGLE_MAPS_API_KEY = 'test-google-key';
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response('Not found', { status: 404 }));
    const response = await request(app).get('/api/solar/roof-area?lat=-55&lng=170');
    expect(response.status).toBe(200);
    expect(response.body.data).toEqual({ available: false, reason: 'NO_COVERAGE' });
  });

  it('distinguishes Google Solar API permission errors from missing configuration', async () => {
    env.GOOGLE_MAPS_API_KEY = 'test-google-key';
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response(JSON.stringify({
      error: { code: 403, status: 'PERMISSION_DENIED', message: 'Permission denied on the service.' },
    }), { status: 403, headers: { 'Content-Type': 'application/json' } }));
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const response = await request(app).get('/api/solar/roof-area?lat=12.9717&lng=77.5946');
    expect(response.status).toBe(200);
    expect(response.body.data).toEqual({ available: false, reason: 'API_REJECTED' });
  });

  it('sums covered roof segments when whole-roof statistics are not provided', async () => {
    env.GOOGLE_MAPS_API_KEY = 'test-google-key';
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response(JSON.stringify({
      center: { latitude: 15, longitude: 79 },
      solarPotential: {
        roofSegmentStats: [
          { stats: { areaMeters2: 40.2 } },
          { stats: { areaMeters2: 25.3 } },
        ],
      },
    }), { status: 200, headers: { 'Content-Type': 'application/json' } }));
    const response = await request(app).get('/api/solar/roof-area?lat=15&lng=79');
    expect(response.body.data).toMatchObject({ available: true, roofAreaM2: 65.5 });
  });

  it('does not report a roof detected far away from the requested pin', async () => {
    env.GOOGLE_MAPS_API_KEY = 'test-google-key';
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response(JSON.stringify({
      center: { latitude: 12.99, longitude: 77.61 },
      solarPotential: { wholeRoofStats: { areaMeters2: 150 } },
    }), { status: 200, headers: { 'Content-Type': 'application/json' } }));
    const response = await request(app).get('/api/solar/roof-area?lat=20&lng=80');
    expect(response.body.data).toEqual({ available: false, reason: 'NO_COVERAGE' });
  });
});
