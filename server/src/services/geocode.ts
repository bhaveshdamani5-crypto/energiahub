import { env } from '../config/env';

const CACHE_TTL_MS = 24 * 60 * 60 * 1000;
const cache = new Map<string, { value: unknown; expiresAt: number }>();
let requestQueue = Promise.resolve();
let lastRequestAt = 0;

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

async function photonSearch(query: string): Promise<GeoResult[]> {
  const url = new URL('https://photon.komoot.io/api/');
  url.search = new URLSearchParams({ q: query.trim(), limit: '5', lang: 'en' }).toString();
  const response = await fetch(url, {
    headers: { 'User-Agent': env.NOMINATIM_USER_AGENT, Accept: 'application/json' },
    signal: AbortSignal.timeout(8000),
  });
  if (!response.ok) throw new Error(`Photon geocoding responded with HTTP ${response.status}`);
  const result = await response.json() as PhotonResult;
  return (result.features ?? []).flatMap((feature) => {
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

export async function searchAddresses(query: string): Promise<GeoResult[]> {
  const key = `search:${query.trim().toLocaleLowerCase()}`;
  const cached = getCached<GeoResult[]>(key);
  if (cached) return cached;

  if (env.GOOGLE_MAPS_API_KEY) {
    try {
      const url = new URL('https://maps.googleapis.com/maps/api/geocode/json');
      url.search = new URLSearchParams({ address: query.trim(), language: 'en' }).toString();
      const results = await googleGeocode(url);
      if (results.length) {
        const mapped = results.map((item) => ({
          displayName: item.formatted_address,
          lat: item.geometry.location.lat,
          lng: item.geometry.location.lng,
        }));
        setCached(key, mapped);
        return mapped;
      }
    } catch (error) {
      console.warn('Google address search failed; trying OpenStreetMap.', error);
    }
  }

  const url = new URL('https://nominatim.openstreetmap.org/search');
  url.search = new URLSearchParams({
    format: 'jsonv2',
    limit: '5',
    q: query.trim(),
  }).toString();
  try {
    const results = await nominatim<NominatimResult[]>(url);
    const mapped = results.map((item) => ({
      displayName: item.display_name,
      lat: Number(item.lat),
      lng: Number(item.lon),
    })).filter((item) => Number.isFinite(item.lat) && Number.isFinite(item.lng));
    if (mapped.length) {
      setCached(key, mapped);
      return mapped;
    }
  } catch (error) {
    console.warn('OpenStreetMap Nominatim search failed; trying the Photon geocoder.', error);
  }

  const mapped = await photonSearch(query);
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
