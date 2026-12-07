import { env } from '../config/env';

const CACHE_TTL_MS = 30 * 24 * 60 * 60 * 1000;
const cache = new Map<string, { value: RoofAreaResult; expiresAt: number }>();

export interface RoofAreaResult {
  available: boolean;
  roofAreaM2?: number;
  imageryQuality?: string;
  imageryDate?: string;
  center?: { lat: number; lng: number };
  reason?: 'NOT_CONFIGURED' | 'API_REJECTED' | 'NO_COVERAGE' | 'UNAVAILABLE' | 'INVALID_DATA';
}

interface GoogleSolarResponse {
  center?: { latitude?: number; longitude?: number };
  imageryDate?: { year?: number; month?: number; day?: number };
  imageryQuality?: string;
  solarPotential?: {
    wholeRoofStats?: { areaMeters2?: number };
    roofSegmentStats?: { stats?: { areaMeters2?: number } }[];
  };
}

function distanceMeters(a: { lat: number; lng: number }, b: { lat: number; lng: number }): number {
  const radians = (degrees: number) => degrees * Math.PI / 180;
  const latDelta = radians(b.lat - a.lat);
  const lngDelta = radians(b.lng - a.lng);
  const value = Math.sin(latDelta / 2) ** 2
    + Math.cos(radians(a.lat)) * Math.cos(radians(b.lat)) * Math.sin(lngDelta / 2) ** 2;
  return 6_371_000 * 2 * Math.atan2(Math.sqrt(value), Math.sqrt(1 - value));
}

export async function getSatelliteRoofArea(lat: number, lng: number): Promise<RoofAreaResult> {
  if (!env.GOOGLE_MAPS_API_KEY) return { available: false, reason: 'NOT_CONFIGURED' };

  const key = `${lat.toFixed(5)},${lng.toFixed(5)}`;
  const cached = cache.get(key);
  if (cached && cached.expiresAt > Date.now()) return cached.value;

  const url = new URL('https://solar.googleapis.com/v1/buildingInsights:findClosest');
  url.search = new URLSearchParams({
    'location.latitude': String(lat),
    'location.longitude': String(lng),
    requiredQuality: 'LOW',
    key: env.GOOGLE_MAPS_API_KEY,
  }).toString();

  try {
    const response = await fetch(url, { signal: AbortSignal.timeout(10000) });
    if (response.status === 404) return { available: false, reason: 'NO_COVERAGE' };
    if (response.status === 403) {
      console.warn('Google Solar API rejected the request. Check API enablement, billing, and key restrictions.');
      return { available: false, reason: 'API_REJECTED' };
    }
    if (!response.ok) {
      console.warn(`Google Solar API returned HTTP ${response.status}.`);
      return { available: false, reason: 'UNAVAILABLE' };
    }

    const result = await response.json() as GoogleSolarResponse;
    if (typeof result.center?.latitude === 'number' && typeof result.center.longitude === 'number'
      && distanceMeters({ lat, lng }, { lat: result.center.latitude, lng: result.center.longitude }) > 50) {
      return { available: false, reason: 'NO_COVERAGE' };
    }
    const roofAreaM2 = result.solarPotential?.wholeRoofStats?.areaMeters2
      ?? result.solarPotential?.roofSegmentStats?.reduce((total, segment) => total + (segment.stats?.areaMeters2 ?? 0), 0);
    if (typeof roofAreaM2 !== 'number' || !Number.isFinite(roofAreaM2) || roofAreaM2 <= 0) {
      console.warn('Google Solar API returned no usable roof area for this building.');
      return { available: false, reason: 'INVALID_DATA' };
    }

    const date = result.imageryDate;
    const value: RoofAreaResult = {
      available: true,
      roofAreaM2: Math.round(roofAreaM2 * 100) / 100,
      ...(result.imageryQuality ? { imageryQuality: result.imageryQuality } : {}),
      ...(date?.year && date.month && date.day ? { imageryDate: `${date.year}-${String(date.month).padStart(2, '0')}-${String(date.day).padStart(2, '0')}` } : {}),
      ...(typeof result.center?.latitude === 'number' && typeof result.center.longitude === 'number'
        ? { center: { lat: result.center.latitude, lng: result.center.longitude } }
        : {}),
    };
    cache.set(key, { value, expiresAt: Date.now() + CACHE_TTL_MS });
    return value;
  } catch (error) {
    console.warn('Google Solar roof-area lookup failed.', error);
    return { available: false, reason: 'UNAVAILABLE' };
  }
}
