import { afterEach, describe, expect, it, vi } from 'vitest';
import { getOsmBuildingFootprint } from '../services/osmBuildingFootprint';

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('OpenStreetMap building footprint lookup', () => {
  it('tries another Overpass endpoint when the primary is unavailable', async () => {
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(new Response('unavailable', { status: 503 }))
      .mockResolvedValueOnce(new Response(JSON.stringify({
        elements: [{
          type: 'way',
          tags: { building: 'yes' },
          geometry: [
            { lat: 12.980, lon: 77.600 },
            { lat: 12.980, lon: 77.602 },
            { lat: 12.982, lon: 77.602 },
            { lat: 12.982, lon: 77.600 },
            { lat: 12.980, lon: 77.600 },
          ],
        }],
      }), { status: 200, headers: { 'Content-Type': 'application/json' } }));
    vi.stubGlobal('fetch', fetchMock);

    const result = await getOsmBuildingFootprint(12.981234, 77.601234);

    expect(result.available).toBe(true);
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(fetchMock.mock.calls[0][0]).toBe('https://overpass-api.de/api/interpreter');
    expect(fetchMock.mock.calls[1][0]).toBe('https://overpass.kumi.systems/api/interpreter');
  });
});
