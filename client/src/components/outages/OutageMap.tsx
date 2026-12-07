'use client';

import { useEffect } from 'react';
import { CircleMarker, MapContainer, Popup, TileLayer, useMap, useMapEvents } from 'react-leaflet';
import type { LatLngExpression, LeafletMouseEvent } from 'leaflet';

export interface OutageReport {
  id: string;
  description: string;
  category: string;
  severity: string;
  status: string;
  lat: number;
  lng: number;
  ward: string | null;
  street: string | null;
  startedAt: string;
  resolvedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

interface OutageMapProps {
  reports: OutageReport[];
  selectedLocation: [number, number];
  onLocationSelect: (location: [number, number]) => void;
}

const severityStyles: Record<string, { color: string; radius: number }> = {
  LOW: { color: '#16a34a', radius: 8 },
  MODERATE: { color: '#eab308', radius: 12 },
  HIGH: { color: '#f97316', radius: 17 },
  CRITICAL: { color: '#dc2626', radius: 22 },
};

function LocationPicker({ onSelect }: { onSelect: OutageMapProps['onLocationSelect'] }) {
  useMapEvents({
    click(event: LeafletMouseEvent) {
      onSelect([event.latlng.lat, event.latlng.lng]);
    },
  });
  return null;
}

function FollowSelection({ location }: { location: [number, number] }) {
  const map = useMap();
  useEffect(() => {
    map.setView(location, map.getZoom());
  }, [location, map]);
  return null;
}

export default function OutageMap({ reports, selectedLocation, onLocationSelect }: OutageMapProps) {
  const center: LatLngExpression = selectedLocation;

  return (
    <div className="relative h-[360px] overflow-hidden rounded-xl border border-slate-200 sm:h-[440px]">
      <MapContainer center={center} zoom={12} scrollWheelZoom className="h-full w-full">
        <TileLayer
          attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
          url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
        />
        <LocationPicker onSelect={onLocationSelect} />
        <FollowSelection location={selectedLocation} />
        {reports.map((report) => {
          const style = severityStyles[report.severity] ?? severityStyles.MODERATE;
          return (
            <CircleMarker
              key={report.id}
              center={[report.lat, report.lng]}
              radius={style.radius}
              pathOptions={{
                color: '#ffffff',
                weight: 2,
                fillColor: style.color,
                fillOpacity: report.status === 'ACTIVE' ? 0.88 : 0.38,
              }}
              bubblingMouseEvents={false}
            >
              <Popup>
                <div className="max-w-56 space-y-1">
                  <p className="font-semibold">{report.severity} · {report.status}</p>
                  <p className="text-xs text-slate-600">{report.category.replaceAll('_', ' ')}</p>
                  <p>{report.description}</p>
                  <p className="text-xs text-slate-600">
                    {[report.street, report.ward].filter(Boolean).join(', ') || 'Location reported'}
                  </p>
                  <p className="text-xs text-slate-500">{new Date(report.startedAt).toLocaleString()}</p>
                </div>
              </Popup>
            </CircleMarker>
          );
        })}
        <CircleMarker
          center={selectedLocation}
          radius={7}
          pathOptions={{ color: '#ffffff', weight: 2, fillColor: '#2563eb', fillOpacity: 1 }}
          bubblingMouseEvents={false}
        >
          <Popup>Selected report location</Popup>
        </CircleMarker>
      </MapContainer>
    </div>
  );
}

export { severityStyles };
