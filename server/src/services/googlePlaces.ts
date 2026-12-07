import { env } from '../config/env';
import { HttpError } from '../lib/httpError';

interface GoogleMoney {
  currencyCode?: string;
  units?: string;
  nanos?: number;
}

interface GooglePlace {
  id?: string;
  displayName?: { text?: string };
  formattedAddress?: string;
  location?: { latitude?: number; longitude?: number };
  rating?: number;
  userRatingCount?: number;
  businessStatus?: string;
  nationalPhoneNumber?: string;
  websiteUri?: string;
  googleMapsUri?: string;
  primaryTypeDisplayName?: { text?: string };
  priceRange?: { startPrice?: GoogleMoney; endPrice?: GoogleMoney };
  photos?: { name?: string; authorAttributions?: { displayName?: string; uri?: string }[] }[];
}

interface GooglePlacesResponse {
  places?: GooglePlace[];
  nextPageToken?: string;
}

export interface NearbySolarInstaller {
  id: string;
  name: string;
  address: string;
  lat: number | null;
  lng: number | null;
  distanceKm: number | null;
  rating: number | null;
  reviewCount: number;
  businessStatus: string | null;
  phone: string | null;
  website: string | null;
  mapsUrl: string | null;
  category: string | null;
  priceRange: { start: number; end: number; currencyCode: string } | null;
  photoUrl: string | null;
  photoAttributions: { name: string; uri: string | null }[];
}

function amount(money?: GoogleMoney): number | null {
  if (!money?.currencyCode) return null;
  const units = Number(money.units ?? 0);
  const nanos = money.nanos ?? 0;
  const value = units + nanos / 1_000_000_000;
  return Number.isFinite(value) && value >= 0 ? value : null;
}

function distanceKm(origin: { lat: number; lng: number }, destination: { lat: number; lng: number }): number {
  const radians = (degrees: number) => degrees * Math.PI / 180;
  const latDelta = radians(destination.lat - origin.lat);
  const lngDelta = radians(destination.lng - origin.lng);
  const rawValue = Math.sin(latDelta / 2) ** 2
    + Math.cos(radians(origin.lat)) * Math.cos(radians(destination.lat)) * Math.sin(lngDelta / 2) ** 2;
  const value = Math.min(1, Math.max(0, rawValue));
  return 6_371 * 2 * Math.atan2(Math.sqrt(value), Math.sqrt(1 - value));
}

function listing(place: GooglePlace, origin: { lat: number; lng: number }): NearbySolarInstaller | null {
  const name = place.displayName?.text?.trim();
  if (!name || !place.id) return null;
  const lat = place.location?.latitude;
  const lng = place.location?.longitude;
  const coordinates = typeof lat === 'number' && Number.isFinite(lat) && typeof lng === 'number' && Number.isFinite(lng)
    ? { lat, lng }
    : null;
  const km = coordinates ? distanceKm(origin, coordinates) : null;
  const start = amount(place.priceRange?.startPrice);
  const end = amount(place.priceRange?.endPrice);
  const currencyCode = place.priceRange?.startPrice?.currencyCode;
  return {
    id: place.id,
    name,
    address: place.formattedAddress ?? 'Address not provided',
    lat: coordinates?.lat ?? null,
    lng: coordinates?.lng ?? null,
    distanceKm: km === null ? null : Math.round(km * 10) / 10,
    rating: typeof place.rating === 'number' && Number.isFinite(place.rating) ? place.rating : null,
    reviewCount: place.userRatingCount ?? 0,
    businessStatus: place.businessStatus ?? null,
    phone: place.nationalPhoneNumber ?? null,
    website: place.websiteUri ?? null,
    mapsUrl: place.googleMapsUri ?? null,
    category: place.primaryTypeDisplayName?.text ?? null,
    priceRange: start !== null && end !== null && currencyCode && place.priceRange?.endPrice?.currencyCode === currencyCode
      ? { start, end, currencyCode }
      : null,
    photoUrl: place.photos?.[0]?.name
      ? `/api/marketplace/place-photo?name=${encodeURIComponent(place.photos[0].name)}&maxWidthPx=640`
      : null,
    photoAttributions: (place.photos?.[0]?.authorAttributions ?? [])
      .flatMap((attribution) => attribution.displayName
        ? [{ name: attribution.displayName, uri: attribution.uri ?? null }]
        : []),
  };
}

export async function searchNearbySolarInstallers(input: {
  lat: number;
  lng: number;
  radiusKm: number;
}): Promise<NearbySolarInstaller[]> {
  if (!env.GOOGLE_MAPS_API_KEY) {
    throw new HttpError('NOT_CONFIGURED', 'Nearby solar businesses need GOOGLE_MAPS_API_KEY with Places API (New) enabled.');
  }
  const headers = {
    'Content-Type': 'application/json',
    'X-Goog-Api-Key': env.GOOGLE_MAPS_API_KEY,
    'X-Goog-FieldMask': [
      'nextPageToken',
      'places.id',
      'places.displayName',
      'places.formattedAddress',
      'places.location',
      'places.rating',
      'places.userRatingCount',
      'places.businessStatus',
      'places.nationalPhoneNumber',
      'places.websiteUri',
      'places.googleMapsUri',
      'places.primaryTypeDisplayName',
      'places.priceRange',
      'places.photos',
    ].join(','),
  };
  const request = {
    textQuery: 'solar panel installation companies',
    languageCode: 'en',
    regionCode: 'IN',
    maxResultCount: 20,
    includePureServiceAreaBusinesses: true,
    locationBias: {
      circle: {
        center: { latitude: input.lat, longitude: input.lng },
        radius: input.radiusKm * 1000,
      },
    },
  };
  const places: GooglePlace[] = [];
  let pageToken: string | undefined;
  for (let page = 0; page < 3; page += 1) {
    const response = await fetch('https://places.googleapis.com/v1/places:searchText', {
      method: 'POST',
      headers,
      body: JSON.stringify({ ...request, ...(pageToken ? { pageToken } : {}) }),
      signal: AbortSignal.timeout(12_000),
    });
    if (response.status === 429) throw new HttpError('RATE_LIMITED', 'Google Places is temporarily rate-limited. Please try again shortly.');
    if (response.status === 403) {
      throw new HttpError('UPSTREAM_ERROR', 'Google Places rejected the request. Enable Places API (New), billing, and this API key’s access.');
    }
    if (!response.ok) throw new HttpError('UPSTREAM_ERROR', `Google Places search failed (HTTP ${response.status}).`);
    const payload = await response.json() as GooglePlacesResponse;
    places.push(...(payload.places ?? []));
    pageToken = payload.nextPageToken;
    if (!pageToken) break;
  }
  const uniquePlaces = new Map(places.flatMap((place) => place.id ? [[place.id, place] as const] : []));
  return [...uniquePlaces.values()]
    .map((place) => listing(place, { lat: input.lat, lng: input.lng }))
    .filter((place): place is NearbySolarInstaller => place !== null)
    .filter((place) => place.distanceKm === null || place.distanceKm <= input.radiusKm)
    .sort((left, right) => (left.distanceKm ?? Number.POSITIVE_INFINITY) - (right.distanceKm ?? Number.POSITIVE_INFINITY));
}

export async function fetchPlacePhoto(name: string, maxWidthPx: number) {
  if (!env.GOOGLE_MAPS_API_KEY) {
    throw new HttpError('NOT_CONFIGURED', 'Google Places photos need GOOGLE_MAPS_API_KEY with Places API (New) enabled.');
  }
  const url = new URL(`https://places.googleapis.com/v1/${name}/media`);
  url.searchParams.set('maxWidthPx', String(maxWidthPx));
  url.searchParams.set('key', env.GOOGLE_MAPS_API_KEY);
  const response = await fetch(url, { signal: AbortSignal.timeout(12_000) });
  if (!response.ok) throw new HttpError('UPSTREAM_ERROR', `Google Places photo request failed (HTTP ${response.status}).`);
  const contentType = response.headers.get('content-type') ?? '';
  if (!contentType.startsWith('image/')) throw new HttpError('UPSTREAM_ERROR', 'Google Places did not return a valid business photo.');
  const bytes = Buffer.from(await response.arrayBuffer());
  if (!bytes.length || bytes.length > 8 * 1024 * 1024) throw new HttpError('UPSTREAM_ERROR', 'The business photo was empty or too large to display.');
  return { bytes, contentType };
}
