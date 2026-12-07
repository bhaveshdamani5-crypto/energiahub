'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import L from 'leaflet';
import area from '@turf/area';
import { Feature, Polygon as GeoPolygon } from 'geojson';
import {
  MapContainer,
  Marker,
  Polygon,
  TileLayer,
  useMap,
  useMapEvents,
} from 'react-leaflet';

export type MapPosition = [number, number];
export type MapMode = 'pin' | 'roof';

interface Props {
  pin: MapPosition | null;
  onPinChange: (position: MapPosition) => void;
  vertices: MapPosition[];
  onVerticesChange: (positions: MapPosition[]) => void;
  mode: MapMode;
  onModeChange: (mode: MapMode) => void;
  focusToken: number;
  finished: boolean;
  onFinishedChange: (finished: boolean) => void;
  onAreaChange: (areaM2: number) => void;
}

const BENGALURU: MapPosition = [12.9716, 77.5946];

function MapController({ pin, focusToken }: Pick<Props, 'pin' | 'focusToken'>) {
  const map = useMap();
  const previousFocus = useRef(focusToken);
  useEffect(() => {
    if (focusToken > 0 && focusToken !== previousFocus.current && pin) map.flyTo(pin, 19, { duration: 1.2 });
    previousFocus.current = focusToken;
  }, [focusToken, map, pin]);
  return null;
}

function MapClicks({ mode, finished, onPinChange, onVerticesChange, vertices }: Pick<Props, 'mode' | 'finished' | 'onPinChange' | 'onVerticesChange' | 'vertices'>) {
  useMapEvents({
    click(event) {
      const position: MapPosition = [event.latlng.lat, event.latlng.lng];
      if (mode === 'pin') onPinChange(position);
      else if (!finished) onVerticesChange([...vertices, position]);
    },
  });
  return null;
}

function MarkerIcon(label: string) {
  return L.divIcon({
    className: '',
    html: `<span class="solar-map-marker">${label}</span>`,
    iconSize: [30, 30],
    iconAnchor: [15, 15],
  });
}

export function RoofMap({
  pin,
  onPinChange,
  vertices,
  onVerticesChange,
  mode,
  onModeChange,
  focusToken,
  finished,
  onFinishedChange,
  onAreaChange,
}: Props) {
  const [satellite, setSatellite] = useState(false);
  useEffect(() => {
    if (focusToken > 0) setSatellite(true);
  }, [focusToken]);
  const closedRing = useMemo(() => {
    if (vertices.length < 3) return null;
    const ring = vertices.map(([lat, lng]) => [lng, lat] as [number, number]);
    return [...ring, ring[0]];
  }, [vertices]);
  const roofArea = useMemo(() => {
    if (!closedRing) return 0;
    const feature: Feature<GeoPolygon> = {
      type: 'Feature',
      properties: {},
      geometry: { type: 'Polygon', coordinates: [closedRing] },
    };
    return Math.round(area(feature) * 100) / 100;
  }, [closedRing]);

  useEffect(() => onAreaChange(roofArea), [onAreaChange, roofArea]);

  function updateVertex(index: number, position: MapPosition) {
    onVerticesChange(vertices.map((vertex, vertexIndex) => vertexIndex === index ? position : vertex));
  }

  return (
    <section aria-label="Roof map" className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 p-3">
        <div className="inline-flex rounded-xl bg-slate-100 p-1" role="group" aria-label="Map action">
          <button type="button" aria-pressed={mode === 'pin'} onClick={() => onModeChange('pin')} className={`rounded-lg px-3 py-2 text-sm font-semibold ${mode === 'pin' ? 'bg-white text-emerald-700 shadow-sm' : 'text-slate-600'}`}>Drop a pin</button>
          <button type="button" aria-pressed={mode === 'roof'} onClick={() => onModeChange('roof')} className={`rounded-lg px-3 py-2 text-sm font-semibold ${mode === 'roof' ? 'bg-white text-emerald-700 shadow-sm' : 'text-slate-600'}`}>Draw roof</button>
        </div>
        <div className="flex items-center gap-2">
          {mode === 'roof' && (
            <>
              <button type="button" onClick={() => { onVerticesChange(vertices.slice(0, -1)); onFinishedChange(false); }} disabled={!vertices.length} className="rounded-lg px-2 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-100 disabled:opacity-40">Undo last point</button>
              <button type="button" onClick={() => { onVerticesChange([]); onFinishedChange(false); }} disabled={!vertices.length} className="rounded-lg px-2 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-100 disabled:opacity-40">Clear roof</button>
              <button type="button" onClick={() => onFinishedChange(true)} disabled={vertices.length < 3} className="rounded-lg bg-emerald-50 px-3 py-2 text-xs font-bold text-emerald-800 disabled:opacity-40">Finish</button>
            </>
          )}
          <label className="sr-only" htmlFor="map-layer">Map layer</label>
          <select id="map-layer" value={satellite ? 'satellite' : 'street'} onChange={(event) => setSatellite(event.target.value === 'satellite')} className="rounded-lg border border-slate-200 bg-white px-2 py-2 text-xs font-semibold text-slate-700">
            <option value="street">Street (OSM)</option>
            <option value="satellite">Satellite</option>
          </select>
        </div>
      </div>
      <div className="relative">
        <MapContainer center={BENGALURU} zoom={13} maxZoom={21} scrollWheelZoom className="h-[360px] w-full sm:h-[440px]">
          {satellite
            ? <TileLayer attribution="Tiles © Esri" url="https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}" maxNativeZoom={19} maxZoom={21} />
            : <TileLayer attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors' url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png" maxNativeZoom={19} maxZoom={21} />}
          <MapController pin={pin} focusToken={focusToken} />
          <MapClicks mode={mode} finished={finished} onPinChange={onPinChange} onVerticesChange={onVerticesChange} vertices={vertices} />
          {pin && (
            <Marker
              position={pin}
              icon={MarkerIcon('⌂')}
              draggable
              eventHandlers={{ dragend: (event) => {
                const marker = event.target as L.Marker;
                const { lat, lng } = marker.getLatLng();
                onPinChange([lat, lng]);
              } }}
            />
          )}
          {vertices.map((vertex, index) => (
            <Marker
              key={`vertex-${index}`}
              position={vertex}
              icon={MarkerIcon(String(index + 1))}
              draggable
              eventHandlers={{ dragend: (event) => {
                const marker = event.target as L.Marker;
                const { lat, lng } = marker.getLatLng();
                updateVertex(index, [lat, lng]);
              } }}
            />
          ))}
          {vertices.length >= 3 && <Polygon positions={vertices} pathOptions={{ color: '#059669', fillColor: '#34d399', fillOpacity: 0.25, weight: 2 }} />}
        </MapContainer>
        <div className="pointer-events-none absolute bottom-3 left-3 rounded-xl bg-white/95 px-3 py-2 text-xs font-semibold text-slate-700 shadow" aria-live="polite">
          {vertices.length >= 3 ? `Roof area: ${roofArea.toLocaleString('en-IN')} m²` : mode === 'roof' ? 'Click the roof corners to outline it' : 'Click the map to place your home pin'}
        </div>
      </div>
      <p className="border-t border-slate-100 px-4 py-3 text-xs leading-relaxed text-slate-500">
        Satellite imagery is for orientation only. Roof area is estimated from your outline; verify dimensions before making an installation decision.
      </p>
    </section>
  );
}
