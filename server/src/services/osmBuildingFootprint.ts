import { env } from '../config/env';

const CACHE_TTL_MS = 24 * 60 * 60 * 1000;
const OVERPASS_ENDPOINTS = [
  'https://overpass-api.de/api/interpreter',
  'https://overpass.kumi.systems/api/interpreter',
];
const cache = new Map<string, { value: BuildingFootprintResult; expiresAt: number }>();
let requestQueue = Promise.resolve();
let lastRequestAt = 0;

interface OverpassRing {
  role?: string;
  type?: string;
  geometry?: { lat?: number; lon?: number }[];
}

interface OverpassElement {
  type?: string;
  tags?: { building?: string };
  geometry?: { lat?: number; lon?: number }[];
  members?: OverpassRing[];
}

interface OverpassResponse {
  elements?: OverpassElement[];
}

export type BuildingFootprintResult = {
  available: true;
  polygon: [number, number][];
} | {
  available: false;
  reason: 'NO_COVERAGE' | 'UNAVAILABLE' | 'INVALID_DATA';
};

function isValidRing(points: [number, number][]): boolean {
  return points.length >= 4
    && points.every(([lat, lng]) => Number.isFinite(lat) && Number.isFinite(lng))
    && points[0][0] === points[points.length - 1][0]
    && points[0][1] === points[points.length - 1][1];
}

function pointOnSegment(point: [number, number], start: [number, number], end: [number, number]): boolean {
  const cross = (point[1] - start[1]) * (end[0] - start[0])
    - (point[0] - start[0]) * (end[1] - start[1]);
  if (Math.abs(cross) > 1e-10) return false;
  return point[0] >= Math.min(start[0], end[0]) - 1e-10
    && point[0] <= Math.max(start[0], end[0]) + 1e-10
    && point[1] >= Math.min(start[1], end[1]) - 1e-10
    && point[1] <= Math.max(start[1], end[1]) + 1e-10;
}

function containsPoint(ring: [number, number][], point: [number, number]): boolean {
  let inside = false;
  for (let index = 0, previous = ring.length - 1; index < ring.length; previous = index, index += 1) {
    const start = ring[previous];
    const end = ring[index];
    if (pointOnSegment(point, start, end)) return true;
    const crosses = (start[0] > point[0]) !== (end[0] > point[0])
      && point[1] < ((end[1] - start[1]) * (point[0] - start[0])) / (end[0] - start[0]) + start[1];
    if (crosses) inside = !inside;
  }
  return inside;
}

function approximateAreaM2(ring: [number, number][]): number {
  const meanLat = ring.reduce((total, point) => total + point[0], 0) / ring.length;
  const longitudeScale = 111_320 * Math.cos(meanLat * Math.PI / 180);
  const [originLat, originLng] = ring[0];
  let twiceArea = 0;
  for (let index = 0; index < ring.length - 1; index += 1) {
    const [lat1, lng1] = ring[index];
    const [lat2, lng2] = ring[index + 1];
    twiceArea += ((lng1 - originLng) * longitudeScale) * ((lat2 - originLat) * 110_540)
      - ((lng2 - originLng) * longitudeScale) * ((lat1 - originLat) * 110_540);
  }
  return Math.abs(twiceArea) / 2;
}

function getOuterRings(element: OverpassElement): [number, number][][] {
  const geometries = element.type === 'way'
    ? [element.geometry]
    : (element.members ?? [])
      .filter((member) => member.type === 'way' && (member.role === 'outer' || !member.role))
      .map((member) => member.geometry);
  return geometries.flatMap((geometry) => {
    if (!geometry) return [];
    const ring = geometry.flatMap((point): [number, number][] => (
      typeof point.lat === 'number' && Number.isFinite(point.lat)
        && typeof point.lon === 'number' && Number.isFinite(point.lon)
        ? [[point.lat, point.lon]]
        : []
    ));
    return isValidRing(ring) ? [ring] : [];
  });
}

function getCandidateRings(element: OverpassElement): [number, number][][] {
  if (!element.tags?.building || element.tags.building === 'no') return [];
  if (element.type === 'relation' && (element.members ?? []).some((member) => member.role === 'inner')) return [];
  const rings = getOuterRings(element);
  return element.type === 'relation' && rings.length !== 1 ? [] : rings;
}

function getCached(key: string): BuildingFootprintResult | undefined {
  const cached = cache.get(key);
  if (!cached) return undefined;
  if (cached.expiresAt <= Date.now()) {
    cache.delete(key);
    return undefined;
  }
  return cached.value;
}

function setCached(key: string, value: BuildingFootprintResult) {
  cache.set(key, { value, expiresAt: Date.now() + CACHE_TTL_MS });
}

async function fetchOverpass(query: string): Promise<Response> {
  const current = requestQueue.then(async () => {
    const wait = Math.max(0, 1000 - (Date.now() - lastRequestAt));
    if (wait) await new Promise((resolve) => setTimeout(resolve, wait));
    lastRequestAt = Date.now();
    let lastError: unknown;
    for (const endpoint of OVERPASS_ENDPOINTS) {
      try {
        const response = await fetch(endpoint, {
          method: 'POST',
          headers: {
            'User-Agent': env.NOMINATIM_USER_AGENT,
            'Content-Type': 'application/x-www-form-urlencoded',
            Accept: 'application/json',
          },
          body: new URLSearchParams({ data: query }),
          signal: AbortSignal.timeout(5000),
        });
        if (response.ok || (response.status < 500 && response.status !== 429)) return response;
        lastError = new Error(`Overpass responded with HTTP ${response.status}`);
        console.warn(`Overpass building lookup returned HTTP ${response.status} at ${endpoint}.`);
      } catch (error) {
        lastError = error;
        console.warn(`Overpass building lookup failed at ${endpoint}.`, error);
      }
    }
    throw lastError ?? new Error('All Overpass endpoints are unavailable.');
  });
  requestQueue = current.then(() => undefined, () => undefined);
  return current;
}

export async function getOsmBuildingFootprint(lat: number, lng: number): Promise<BuildingFootprintResult> {
  const key = `${lat.toFixed(6)},${lng.toFixed(6)}`;
  const cached = getCached(key);
  if (cached) return cached;

  const latDelta = 0.001;
  const lngDelta = Math.min(1, latDelta / Math.max(0.1, Math.cos(lat * Math.PI / 180)));
  const south = Math.max(-90, lat - latDelta);
  const north = Math.min(90, lat + latDelta);
  const west = Math.max(-180, lng - lngDelta);
  const east = Math.min(180, lng + lngDelta);
  const query = `[out:json][timeout:5];(way["building"](${south},${west},${north},${east});relation["building"](${south},${west},${north},${east}););out geom;`;

  try {
    const response = await fetchOverpass(query);
    if (!response.ok) {
      console.warn(`Overpass building lookup returned HTTP ${response.status}.`);
      return { available: false, reason: 'UNAVAILABLE' };
    }

    const result = await response.json() as OverpassResponse;
    const point: [number, number] = [lat, lng];
    const candidates = (result.elements ?? []).flatMap((element) => getCandidateRings(element))
      .filter((ring) => containsPoint(ring, point))
      .sort((a, b) => approximateAreaM2(a) - approximateAreaM2(b));
    if (!candidates.length) {
      const value: BuildingFootprintResult = { available: false, reason: 'NO_COVERAGE' };
      setCached(key, value);
      return value;
    }

    const polygon = candidates[0].slice(0, -1);
    if (polygon.length < 3) return { available: false, reason: 'INVALID_DATA' };
    const value: BuildingFootprintResult = { available: true, polygon };
    setCached(key, value);
    return value;
  } catch (error) {
    console.warn('OpenStreetMap building-footprint lookup failed.', error);
    return { available: false, reason: 'UNAVAILABLE' };
  }
}
