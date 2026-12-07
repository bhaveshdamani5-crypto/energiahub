'use client';

import { Input } from '@/components/ui/Input';
import { Card } from '@/components/ui/Card';
import { MapPosition } from './RoofMap';

interface Props {
  pin: MapPosition | null;
  drawnArea: number;
  footprintStatus: 'idle' | 'loading' | 'available' | 'no-coverage' | 'unavailable';
  satelliteAreaStatus: 'idle' | 'loading' | 'available' | 'no-coverage' | 'unavailable';
  satelliteAreaM2: number | null;
  satelliteImageryDate: string | null;
  roofAreaSource: 'satellite' | 'map-outline' | 'drawn-outline' | 'manual' | 'none';
  areaOverride: string;
  onAreaOverrideChange: (value: string) => void;
  monthlyConsumption: string;
  onMonthlyConsumptionChange: (value: string) => void;
  costPerKwInr: string;
  onCostPerKwInrChange: (value: string) => void;
  stateCategory: 'GENERAL' | 'SPECIAL';
  onStateCategoryChange: (value: 'GENERAL' | 'SPECIAL') => void;
  tariff: string;
  onTariffChange: (value: string) => void;
  error?: string;
}

export function RoofInputPanel({
  pin,
  drawnArea,
  footprintStatus,
  satelliteAreaStatus,
  satelliteAreaM2,
  satelliteImageryDate,
  roofAreaSource,
  areaOverride,
  onAreaOverrideChange,
  monthlyConsumption,
  onMonthlyConsumptionChange,
  costPerKwInr,
  onCostPerKwInrChange,
  stateCategory,
  onStateCategoryChange,
  tariff,
  onTariffChange,
  error,
}: Props) {
  const displayedArea = areaOverride.trim() ? Number(areaOverride) : roofAreaSource === 'satellite' ? satelliteAreaM2 ?? drawnArea : drawnArea;
  const areaPlaceholder = displayedArea > 0 ? displayedArea.toFixed(1) : 'e.g. 80';
  const areaHint = areaOverride.trim()
    ? 'Your entered area overrides the automatic roof estimate.'
    : roofAreaSource === 'satellite'
      ? 'Estimated automatically from Google Solar imagery. Check the image date and verify the roof before relying on this planning estimate.'
      : roofAreaSource === 'drawn-outline'
        ? 'Calculated from the outline you drew on the map.'
        : roofAreaSource === 'map-outline'
          ? 'Calculated from the mapped building footprint. It may not match the usable roof area.'
          : 'Choose a location to estimate roof area automatically, or draw an outline on the map.';

  return (
    <Card>
      <div className="flex items-start justify-between gap-3">
        <div>
          <h2 className="text-lg font-bold text-slate-900">PM Surya Ghar scheme inputs</h2>
          <p className="mt-1 text-sm text-slate-500">Use your roof outline, monthly bill units, and a local system-cost estimate.</p>
        </div>
        <span className="rounded-xl bg-emerald-50 px-3 py-2 text-sm font-bold text-emerald-800">
          {displayedArea > 0 ? `${displayedArea.toLocaleString('en-IN', { maximumFractionDigits: 1 })} m²` : 'No area yet'}
        </span>
      </div>
      <p className="mt-4 rounded-xl bg-slate-50 p-3 text-xs text-slate-600">
        {pin ? <>Home pin: <span className="font-semibold">{pin[0].toFixed(5)}, {pin[1].toFixed(5)}</span></> : 'Place a home pin on the map to set the solar location.'}
      </p>
      {footprintStatus === 'loading' && <p role="status" className="mt-3 text-xs font-medium text-slate-600">Looking for a mapped building outline in OpenStreetMap…</p>}
      {footprintStatus === 'available' && (
        <p role="status" className="mt-3 rounded-xl bg-emerald-50 p-3 text-xs text-emerald-900">
          A mapped building outline was selected. Check that it matches the roof in the imagery and adjust its points if needed.
        </p>
      )}
      {footprintStatus === 'no-coverage' && (
        <p role="status" className="mt-3 rounded-xl bg-amber-50 p-3 text-xs text-amber-900">
          No OpenStreetMap building outline was found at this location. Try moving the pin onto the building, or draw the roof outline manually.
        </p>
      )}
      {footprintStatus === 'unavailable' && (
        <p role="status" className="mt-3 rounded-xl bg-amber-50 p-3 text-xs text-amber-900">
          The OpenStreetMap lookup is temporarily unavailable. You can still draw the roof outline or enter an area manually.
        </p>
      )}
      {satelliteAreaStatus === 'loading' && <p role="status" className="mt-3 text-xs font-medium text-slate-600">Estimating roof area from available satellite solar data…</p>}
      {satelliteAreaStatus === 'available' && satelliteAreaM2 !== null && (
        <p role="status" className="mt-3 rounded-xl bg-sky-50 p-3 text-xs text-sky-900">
          Automatic roof estimate: {satelliteAreaM2.toLocaleString('en-IN', { maximumFractionDigits: 1 })} m²{satelliteImageryDate ? ` · imagery ${satelliteImageryDate}` : ''}. Verify it against your roof; this is not a site survey.
        </p>
      )}
      {(satelliteAreaStatus === 'no-coverage' || satelliteAreaStatus === 'unavailable') && (
        <p role="status" className="mt-3 rounded-xl bg-amber-50 p-3 text-xs text-amber-900">
          Automatic satellite roof measurement is unavailable here. The map outline or your own roof drawing can still estimate the area.
        </p>
      )}
      <div className="mt-4 grid gap-4 sm:grid-cols-2">
        <Input
          label="Adjust roof area (m², optional)"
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
          required
          placeholder="e.g. 240"
          value={monthlyConsumption}
          onChange={(event) => onMonthlyConsumptionChange(event.target.value)}
          hint="Required to size the system to your household. Use the units from your latest electricity bill."
          error={monthlyConsumption && (!Number.isFinite(Number(monthlyConsumption)) || Number(monthlyConsumption) < 0 || Number(monthlyConsumption) > 10000) ? 'Enter a value from 0 to 10,000 kWh.' : undefined}
        />
        <Input
          label="Installed system estimate (₹/kW)"
          type="number"
          min="20000"
          max="120000"
          step="1000"
          inputMode="numeric"
          required
          value={costPerKwInr}
          onChange={(event) => onCostPerKwInrChange(event.target.value)}
          hint="Starts at ₹50,000/kW; adjust to a local vendor quote. This is separate from scheme support."
          error={costPerKwInr && (!Number.isFinite(Number(costPerKwInr)) || Number(costPerKwInr) < 20000 || Number(costPerKwInr) > 120000) ? 'Enter a cost from ₹20,000 to ₹1,20,000 per kW.' : undefined}
        />
        <div>
          <label htmlFor="solar-state-category" className="mb-1.5 block text-sm font-medium text-slate-700">PM Surya Ghar state category</label>
          <select
            id="solar-state-category"
            value={stateCategory}
            onChange={(event) => onStateCategoryChange(event.target.value === 'SPECIAL' ? 'SPECIAL' : 'GENERAL')}
            className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-sm focus:border-emerald-500 focus:outline-none focus:ring-2 focus:ring-emerald-200"
          >
            <option value="GENERAL">General states and UTs</option>
            <option value="SPECIAL">Special-category states and UTs</option>
          </select>
          <p className="mt-1 text-xs leading-relaxed text-slate-500">Special: North-Eastern states, Sikkim, Himachal Pradesh, Uttarakhand, Jammu and Kashmir, Ladakh, Lakshadweep, and Andaman and Nicobar Islands.</p>
        </div>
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
      <p className="mt-4 text-xs leading-relaxed text-slate-500">
        Building outlines © <a className="underline" href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">OpenStreetMap contributors</a>. Coverage can be incomplete or misaligned; this is a horizontal footprint, not the sloped roof surface or usable panel area.
      </p>
      {error && <p role="alert" className="mt-4 rounded-xl bg-red-50 p-3 text-sm text-red-700">{error}</p>}
    </Card>
  );
}
