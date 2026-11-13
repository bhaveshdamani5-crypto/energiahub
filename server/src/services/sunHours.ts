import { CONSTANTS } from '../config/constants';

const CACHE_TTL_MS = 30 * 24 * 60 * 60 * 1000;
const cache = new Map<string, { value: number; expiresAt: number }>();

interface NasaResponse {
  properties?: {
    parameter?: {
      ALLSKY_SFC_SW_DWN?: {
        ANN?: number;
      };
    };
  };
}

export async function getPeakSunHours(lat: number, lng: number): Promise<{ peakSunHours: number; source: 'NASA_POWER' | 'FALLBACK' }> {
  const key = `${lat.toFixed(1)},${lng.toFixed(1)}`;
  const cached = cache.get(key);
  if (cached && cached.expiresAt > Date.now()) return { peakSunHours: cached.value, source: 'NASA_POWER' };

  const fallback = { peakSunHours: CONSTANTS.DEFAULT_PEAK_SUN_HOURS, source: 'FALLBACK' as const };
  const url = new URL('https://power.larc.nasa.gov/api/temporal/climatology/point');
  url.search = new URLSearchParams({
    parameters: 'ALLSKY_SFC_SW_DWN',
    community: 'RE',
    longitude: String(lng),
    latitude: String(lat),
    format: 'JSON',
  }).toString();

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 8000);
  try {
    const response = await fetch(url, { signal: controller.signal });
    if (!response.ok) throw new Error(`NASA POWER responded with HTTP ${response.status}`);
    const payload = (await response.json()) as NasaResponse;
    const value = payload.properties?.parameter?.ALLSKY_SFC_SW_DWN?.ANN;
    if (typeof value !== 'number' || !Number.isFinite(value) || value === -999) {
      throw new Error('NASA POWER returned no valid annual solar irradiance value');
    }
    const peakSunHours = Math.max(CONSTANTS.MIN_PEAK_SUN_HOURS, Math.min(CONSTANTS.MAX_PEAK_SUN_HOURS, value));
    cache.set(key, { value: peakSunHours, expiresAt: Date.now() + CACHE_TTL_MS });
    return { peakSunHours, source: 'NASA_POWER' };
  } catch (error) {
    console.warn('NASA POWER sun-hours lookup failed; using the configured fallback.', error);
    return fallback;
  } finally {
    clearTimeout(timeout);
  }
}
