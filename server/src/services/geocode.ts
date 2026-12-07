import { env } from '../config/env';

const CACHE_TTL_MS = 24 * 60 * 60 * 1000;
const cache = new Map<string, { value: unknown; expiresAt: number }>();
let requestQueue = Promise.resolve();
let lastRequestAt = 0;
const BENGALURU_CENTER = { lat: 12.9716, lng: 77.5946 };
const BENGALURU_BOUNDS = {
  minLat: 12.55,
  maxLat: 13.3,
  minLng: 77.15,
  maxLng: 78.1,
};

export type AddressSearchContext = 'BENGALURU';

interface NominatimResult {
  display_name: string;
  lat: string;
  lon: string;
  address?: Record<string, string>;
}

interface GoogleGeocodeResult {
  formatted_address: string;
  geometry: { location: { lat: number; lng: number } };
  address_components?: { long_name: string; types: string[] }[];
}

interface GoogleGeocodeResponse {
  status: string;
  error_message?: string;
  results: GoogleGeocodeResult[];
}

interface PhotonResult {
  features?: {
    geometry?: { coordinates?: [number, number] };
    properties?: {
      name?: string;
      housenumber?: string;
      street?: string;
      postcode?: string;
      city?: string;
      state?: string;
      country?: string;
    };
  }[];
}

export interface GeoResult {
  displayName: string;
  lat: number;
  lng: number;
}

export interface ReverseGeoResult {
  displayName: string;
  ward?: string;
  suburb?: string;
  city?: string;
}

async function nominatim<T>(url: URL): Promise<T> {
  const current = requestQueue.then(async () => {
    const wait = Math.max(0, 1000 - (Date.now() - lastRequestAt));
    if (wait) await new Promise((resolve) => setTimeout(resolve, wait));
    lastRequestAt = Date.now();
    const response = await fetch(url, {
      headers: { 'User-Agent': env.NOMINATIM_USER_AGENT, Accept: 'application/json' },
      signal: AbortSignal.timeout(8000),
    });
    if (!response.ok) throw new Error(`Nominatim responded with HTTP ${response.status}`);
    return (await response.json()) as T;
  });
  requestQueue = current.then(() => undefined, () => undefined);
  return current;
}

async function googleGeocode(url: URL): Promise<GoogleGeocodeResult[]> {
  url.searchParams.set('key', env.GOOGLE_MAPS_API_KEY);
  const response = await fetch(url, { signal: AbortSignal.timeout(8000) });
  if (!response.ok) throw new Error(`Google Geocoding responded with HTTP ${response.status}`);
  const result = await response.json() as GoogleGeocodeResponse;
  if (result.status !== 'OK' && result.status !== 'ZERO_RESULTS') {
    throw new Error(`Google Geocoding failed: ${result.error_message ?? result.status}`);
  }
  return result.results ?? [];
}

function googleAddressComponents(result: GoogleGeocodeResult, type: string): string | undefined {
  return result.address_components?.find((component) => component.types.includes(type))?.long_name;
}

function prioritizeBengaluru(results: GeoResult[], context?: AddressSearchContext): GeoResult[] {
  if (context !== 'BENGALURU') return results;
  return results
    .map((result, index) => ({
      result,
      index,
      insideBengaluru:
        result.lat >= BENGALURU_BOUNDS.minLat
        && result.lat <= BENGALURU_BOUNDS.maxLat
        && result.lng >= BENGALURU_BOUNDS.minLng
        && result.lng <= BENGALURU_BOUNDS.maxLng,
    }))
    .sort((left, right) => Number(right.insideBengaluru) - Number(left.insideBengaluru) || left.index - right.index)
    .map(({ result }) => result);
}

async function photonSearch(query: string, context?: AddressSearchContext): Promise<GeoResult[]> {
  const url = new URL('https://photon.komoot.io/api/');
  const params = new URLSearchParams({ q: query.trim(), limit: '10', lang: 'en' });
  if (context === 'BENGALURU') {
    params.set('lat', String(BENGALURU_CENTER.lat));
    params.set('lon', String(BENGALURU_CENTER.lng));
  }
  url.search = params.toString();
  const response = await fetch(url, {
    headers: { 'User-Agent': env.NOMINATIM_USER_AGENT, Accept: 'application/json' },
    signal: AbortSignal.timeout(8000),
  });
  if (!response.ok) throw new Error(`Photon geocoding responded with HTTP ${response.status}`);
  const result = await response.json() as PhotonResult;
  const mapped = (result.features ?? []).flatMap((feature) => {
    const coordinates = feature.geometry?.coordinates;
    if (!coordinates || !Number.isFinite(coordinates[0]) || !Number.isFinite(coordinates[1])) return [];
    const properties = feature.properties ?? {};
    const displayName = [
      [properties.housenumber, properties.street].filter(Boolean).join(' '),
      properties.name,
      properties.postcode,
      properties.city,
      properties.state,
      properties.country,
    ].filter(Boolean).filter((value, index, list) => list.indexOf(value) === index).join(', ');
    return [{ displayName, lng: coordinates[0], lat: coordinates[1] }];
  });
  return prioritizeBengaluru(mapped, context);
}

function getCached<T>(key: string): T | undefined {
  const cached = cache.get(key);
  if (!cached) return undefined;
  if (cached.expiresAt <= Date.now()) {
    cache.delete(key);
    return undefined;
  }
  return cached.value as T;
}

function setCached(key: string, value: unknown) {
  cache.set(key, { value, expiresAt: Date.now() + CACHE_TTL_MS });
}

export async function searchAddresses(query: string, context?: AddressSearchContext): Promise<GeoResult[]> {
  const key = `search:${context ?? 'global'}:${query.trim().toLocaleLowerCase()}`;
  const cached = getCached<GeoResult[]>(key);
  if (cached) return cached;

  if (env.GOOGLE_MAPS_API_KEY) {
    try {
      const url = new URL('https://maps.googleapis.com/maps/api/geocode/json');
      url.search = new URLSearchParams({ address: query.trim(), language: 'en' }).toString();
      if (context === 'BENGALURU') {
        url.searchParams.set('region', 'in');
        url.searchParams.set(
          'bounds',
          `${BENGALURU_BOUNDS.minLat},${BENGALURU_BOUNDS.minLng}|${BENGALURU_BOUNDS.maxLat},${BENGALURU_BOUNDS.maxLng}`,
        );
      }
      const results = await googleGeocode(url);
      if (results.length) {
        const mapped = prioritizeBengaluru(results.map((item) => ({
          displayName: item.formatted_address,
          lat: item.geometry.location.lat,
          lng: item.geometry.location.lng,
        })), context);
        setCached(key, mapped);
        return mapped;
      }
    } catch (error) {
      console.warn('Google address search failed; trying OpenStreetMap.', error);
    }
  }

  const url = new URL('https://nominatim.openstreetmap.org/search');
  const params = new URLSearchParams({
    format: 'jsonv2',
    limit: '10',
    q: query.trim(),
  });
  if (context === 'BENGALURU') {
    params.set(
      'viewbox',
      `${BENGALURU_BOUNDS.minLng},${BENGALURU_BOUNDS.maxLat},${BENGALURU_BOUNDS.maxLng},${BENGALURU_BOUNDS.minLat}`,
    );
    params.set('bounded', '0');
  }
  url.search = params.toString();
  try {
    const results = await nominatim<NominatimResult[]>(url);
    const mapped = prioritizeBengaluru(results.map((item) => ({
      displayName: item.display_name,
      lat: Number(item.lat),
      lng: Number(item.lon),
    })).filter((item) => Number.isFinite(item.lat) && Number.isFinite(item.lng)), context);
    if (mapped.length) {
      setCached(key, mapped);
      return mapped;
    }
  } catch (error) {
    console.warn('OpenStreetMap Nominatim search failed; trying the Photon geocoder.', error);
  }

  const mapped = await photonSearch(query, context);
  setCached(key, mapped);
  return mapped;
}

export async function reverseGeocode(lat: number, lng: number): Promise<ReverseGeoResult> {
  const key = `reverse:${lat.toFixed(5)},${lng.toFixed(5)}`;
  const cached = getCached<ReverseGeoResult>(key);
  if (cached) return cached;

  if (env.GOOGLE_MAPS_API_KEY) {
    try {
      const url = new URL('https://maps.googleapis.com/maps/api/geocode/json');
      url.search = new URLSearchParams({ latlng: `${lat},${lng}`, language: 'en' }).toString();
      const results = await googleGeocode(url);
      const result = results[0];
      if (result) {
        const mapped: ReverseGeoResult = {
          displayName: result.formatted_address,
          ...(googleAddressComponents(result, 'administrative_area_level_2') ? { ward: googleAddressComponents(result, 'administrative_area_level_2') } : {}),
          ...(googleAddressComponents(result, 'sublocality') ? { suburb: googleAddressComponents(result, 'sublocality') } : {}),
          ...(googleAddressComponents(result, 'locality') ? { city: googleAddressComponents(result, 'locality') } : {}),
        };
        setCached(key, mapped);
        return mapped;
      }
    } catch (error) {
      console.warn('Google reverse geocoding failed; trying OpenStreetMap.', error);
    }
  }

  const url = new URL('https://nominatim.openstreetmap.org/reverse');
  url.search = new URLSearchParams({
    format: 'jsonv2',
    lat: String(lat),
    lon: String(lng),
    zoom: '18',
    addressdetails: '1',
  }).toString();
  const result = await nominatim<NominatimResult>(url);
  const address = result.address ?? {};
  const mapped: ReverseGeoResult = {
    displayName: result.display_name,
    ...(address.city_district || address.district ? { ward: address.city_district ?? address.district } : {}),
    ...(address.suburb || address.neighbourhood ? { suburb: address.suburb ?? address.neighbourhood } : {}),
    ...(address.city || address.town || address.village ? { city: address.city ?? address.town ?? address.village } : {}),
  };
  setCached(key, mapped);
  return mapped;
}
