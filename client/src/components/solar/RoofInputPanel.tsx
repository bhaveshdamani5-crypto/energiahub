'use client';

import { Input } from '@/components/ui/Input';
import { Card } from '@/components/ui/Card';
import { MapPosition } from './RoofMap';

interface Props {
  pin: MapPosition | null;
  drawnArea: number;
  satelliteArea: number | null;
  satelliteAreaStatus: 'idle' | 'loading' | 'available' | 'not-configured' | 'no-coverage' | 'unavailable';
  imageryQuality?: string;
  imageryDate?: string;
  areaOverride: string;
  onAreaOverrideChange: (value: string) => void;
  monthlyConsumption: string;
  onMonthlyConsumptionChange: (value: string) => void;
  tariff: string;
  onTariffChange: (value: string) => void;
  error?: string;
}

export function RoofInputPanel({
  pin,
  drawnArea,
  satelliteArea,
  satelliteAreaStatus,
  imageryQuality,
  imageryDate,
  areaOverride,
  onAreaOverrideChange,
  monthlyConsumption,
  onMonthlyConsumptionChange,
  tariff,
  onTariffChange,
  error,
}: Props) {
  const effectiveArea = areaOverride.trim() ? Number(areaOverride) : drawnArea > 0 ? drawnArea : satelliteArea ?? 0;
  const areaPlaceholder = drawnArea > 0 ? drawnArea.toFixed(1) : satelliteArea ? satelliteArea.toFixed(1) : 'e.g. 80';
  const areaHint = areaOverride.trim()
    ? 'Your entered area is used for the calculation.'
    : drawnArea > 0
      ? 'Area is calculated from your roof outline. You can enter a value to override it.'
      : satelliteArea
        ? `Estimated from Google Solar imagery${imageryQuality ? ` (${imageryQuality.toLowerCase()} quality)` : ''}${imageryDate ? ` dated ${imageryDate}` : ''}. Verify before relying on it.`
        : "Use this if you can't see your roof clearly.";

  return (
    <Card>
      <div className="flex items-start justify-between gap-3">
        <div>
          <h2 className="text-lg font-bold text-slate-900">Roof & energy details</h2>
          <p className="mt-1 text-sm text-slate-500">Use your roof outline or enter an approximate usable roof area.</p>
        </div>
        <span className="rounded-xl bg-emerald-50 px-3 py-2 text-sm font-bold text-emerald-800">
          {effectiveArea > 0 ? `${effectiveArea.toLocaleString('en-IN', { maximumFractionDigits: 1 })} m²` : 'No area yet'}
        </span>
      </div>
      <p className="mt-4 rounded-xl bg-slate-50 p-3 text-xs text-slate-600">
        {pin ? <>Home pin: <span className="font-semibold">{pin[0].toFixed(5)}, {pin[1].toFixed(5)}</span></> : 'Place a home pin on the map to set the solar location.'}
      </p>
      {satelliteAreaStatus === 'loading' && <p role="status" className="mt-3 text-xs font-medium text-slate-600">Checking satellite roof data for this location…</p>}
      {satelliteAreaStatus === 'available' && satelliteArea && !areaOverride.trim() && drawnArea === 0 && (
        <p role="status" className="mt-3 rounded-xl bg-emerald-50 p-3 text-xs text-emerald-900">
          Satellite imagery estimates this building’s total roof area at <strong>{satelliteArea.toLocaleString('en-IN', { maximumFractionDigits: 1 })} m²</strong>. It may include unusable or shaded sections; outline the usable roof or enter an override for a better estimate.
        </p>
      )}
      {satelliteAreaStatus === 'not-configured' && (
        <p role="status" className="mt-3 rounded-xl bg-amber-50 p-3 text-xs leading-relaxed text-amber-900">
          Automatic satellite roof measurement needs a Google Maps API key with the Geocoding API and Solar API enabled. You can still outline the roof or enter an area manually.
        </p>
      )}
      {satelliteAreaStatus === 'no-coverage' && (
        <p role="status" className="mt-3 rounded-xl bg-amber-50 p-3 text-xs text-amber-900">
          Google has no rooftop imagery data for this exact location. Move the pin onto the building or use the roof outline/manual area instead.
        </p>
      )}
      {satelliteAreaStatus === 'unavailable' && (
        <p role="status" className="mt-3 rounded-xl bg-amber-50 p-3 text-xs text-amber-900">
          Automatic roof data is temporarily unavailable here. You can still outline the roof or enter an area manually.
        </p>
      )}
      <div className="mt-4 grid gap-4 sm:grid-cols-2">
        <Input
          label="Manual area override (m²)"
          type="number"
          min="1"
          max="5000"
          step="0.1"
          inputMode="decimal"
          placeholder={areaPlaceholder}
          value={areaOverride}
          onChange={(event) => onAreaOverrideChange(event.target.value)}
          hint={areaHint}
          error={areaOverride && (!Number.isFinite(Number(areaOverride)) || Number(areaOverride) <= 0 || Number(areaOverride) > 5000) ? 'Enter an area between 1 and 5,000 m².' : undefined}
        />
        <Input
          label="Monthly electricity use (kWh)"
          type="number"
          min="0"
          max="10000"
          step="1"
          inputMode="decimal"
          placeholder="Optional"
          value={monthlyConsumption}
          onChange={(event) => onMonthlyConsumptionChange(event.target.value)}
          hint="Helps size the system to your household use."
          error={monthlyConsumption && (!Number.isFinite(Number(monthlyConsumption)) || Number(monthlyConsumption) < 0 || Number(monthlyConsumption) > 10000) ? 'Enter a value from 0 to 10,000 kWh.' : undefined}
        />
        <Input
          label="Electricity tariff (₹ / kWh)"
          type="number"
          min="1"
          max="30"
          step="0.1"
          inputMode="decimal"
          value={tariff}
          onChange={(event) => onTariffChange(event.target.value)}
          hint="Illustrative default: ₹7 per kWh."
          error={tariff && (!Number.isFinite(Number(tariff)) || Number(tariff) < 1 || Number(tariff) > 30) ? 'Enter a tariff between ₹1 and ₹30.' : undefined}
        />
      </div>
      {error && <p role="alert" className="mt-4 rounded-xl bg-red-50 p-3 text-sm text-red-700">{error}</p>}
    </Card>
  );
}
