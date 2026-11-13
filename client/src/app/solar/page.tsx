'use client';

import dynamic from 'next/dynamic';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { AddressSearch } from '@/components/solar/AddressSearch';
import { MapMode, MapPosition } from '@/components/solar/RoofMap';
import { RoofInputPanel } from '@/components/solar/RoofInputPanel';
import { SolarResults } from '@/components/solar/SolarResults';
import { Card } from '@/components/ui/Card';
import { Spinner } from '@/components/ui/Spinner';
import { api, errorMessage } from '@/lib/api';
import { useAuth } from '@/lib/auth';

const RoofMap = dynamic(
  () => import('@/components/solar/RoofMap').then((module) => module.RoofMap),
  { ssr: false, loading: () => <div className="flex h-[360px] items-center justify-center rounded-2xl bg-slate-100 text-sm font-medium text-slate-500 sm:h-[440px]"><Spinner size={28} /><span className="ml-3">Loading interactive map…</span></div> },
);

interface EstimateInputs {
  lat: number;
  lng: number;
  roofAreaM2: number;
  monthlyConsumptionKwh?: number;
  tariffInrPerKwh?: number;
}

interface SatelliteRoofArea {
  available: boolean;
  roofAreaM2?: number;
  imageryQuality?: string;
  imageryDate?: string;
  reason?: 'NOT_CONFIGURED' | 'NO_COVERAGE' | 'UNAVAILABLE' | 'INVALID_DATA';
}

interface SavedAssessment {
  id: string;
  label: string | null;
  address: string | null;
  lat: number;
  lng: number;
  roofAreaM2: number;
  recommendedCapacityKw: number;
  monthlySavingsInr: number;
  paybackYears: number | null;
  createdAt: string;
  polygon: MapPosition[] | null;
  inputs: EstimateInputs & { polygon?: MapPosition[] };
}

function formatCurrency(value: number) {
  return new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 0 }).format(value);
}

export default function SolarPage() {
  const { user, loading: authLoading } = useAuth();
  const [pin, setPin] = useState<MapPosition | null>(null);
  const [vertices, setVertices] = useState<MapPosition[]>([]);
  const [mapMode, setMapMode] = useState<MapMode>('pin');
  const [roofFinished, setRoofFinished] = useState(false);
  const [drawnArea, setDrawnArea] = useState(0);
  const [satelliteArea, setSatelliteArea] = useState<number | null>(null);
  const [satelliteAreaStatus, setSatelliteAreaStatus] = useState<'idle' | 'loading' | 'available' | 'not-configured' | 'no-coverage' | 'unavailable'>('idle');
  const [imageryQuality, setImageryQuality] = useState<string>();
  const [imageryDate, setImageryDate] = useState<string>();
  const [manualArea, setManualArea] = useState('');
  const [monthlyConsumption, setMonthlyConsumption] = useState('');
  const [tariff, setTariff] = useState('7');
  const [address, setAddress] = useState('');
  const [focusToken, setFocusToken] = useState(0);
  const [autoCalculateToken, setAutoCalculateToken] = useState(0);
  const [saved, setSaved] = useState<SavedAssessment[]>([]);
  const [savedLoading, setSavedLoading] = useState(false);
  const [savedError, setSavedError] = useState('');
  const [deletingId, setDeletingId] = useState('');
  const [loadedMessage, setLoadedMessage] = useState('');

  const areaValue = manualArea.trim() ? Number(manualArea) : drawnArea > 0 ? drawnArea : satelliteArea ?? 0;
  const areaValid = Number.isFinite(areaValue) && areaValue >= 1 && areaValue <= 5000;
  const consumptionValue = monthlyConsumption.trim() ? Number(monthlyConsumption) : undefined;
  const consumptionValid = consumptionValue === undefined || (Number.isFinite(consumptionValue) && consumptionValue >= 0 && consumptionValue <= 10000);
  const tariffValue = Number(tariff);
  const tariffValid = Number.isFinite(tariffValue) && tariffValue >= 1 && tariffValue <= 30;
  const canCalculate = Boolean(pin) && areaValid && consumptionValid && tariffValid;
  const validationMessage = !pin
    ? 'Place a pin or choose a search result to set your home location.'
    : !areaValid
      ? 'Outline the roof on the map or enter a manual area from 1 to 5,000 m².'
      : !consumptionValid
        ? 'Monthly consumption must be between 0 and 10,000 kWh.'
        : !tariffValid
          ? 'Tariff must be between ₹1 and ₹30 per kWh.'
          : '';
  const estimateInputs = useMemo<EstimateInputs | null>(() => {
    if (!pin || !canCalculate) return null;
    return {
      lat: pin[0],
      lng: pin[1],
      roofAreaM2: areaValue,
      ...(consumptionValue === undefined ? {} : { monthlyConsumptionKwh: consumptionValue }),
      tariffInrPerKwh: tariffValue,
    };
  }, [areaValue, canCalculate, consumptionValue, pin, tariffValue]);

  const loadSaved = useCallback(async () => {
    if (!user) {
      setSaved([]);
      return;
    }
    setSavedLoading(true);
    setSavedError('');
    try {
      const response = await api<{ assessments: SavedAssessment[] }>('/solar/assessments?page=1&pageSize=50');
      setSaved(response.assessments);
    } catch (reason) {
      setSavedError(errorMessage(reason, 'Could not load your saved assessments.'));
    } finally {
      setSavedLoading(false);
    }
  }, [user]);

  useEffect(() => {
    if (!authLoading) void loadSaved();
  }, [authLoading, loadSaved]);

  useEffect(() => {
    if (!pin) {
      setSatelliteArea(null);
      setSatelliteAreaStatus('idle');
      setImageryQuality(undefined);
      setImageryDate(undefined);
      return;
    }

    let active = true;
    const [lat, lng] = pin;
    setSatelliteArea(null);
    setSatelliteAreaStatus('loading');
    setImageryQuality(undefined);
    setImageryDate(undefined);
    api<SatelliteRoofArea>(`/solar/roof-area?lat=${lat}&lng=${lng}`)
      .then((result) => {
        if (!active) return;
        if (result.available && result.roofAreaM2) {
          setSatelliteArea(result.roofAreaM2);
          setSatelliteAreaStatus('available');
          setImageryQuality(result.imageryQuality);
          setImageryDate(result.imageryDate);
          return;
        }
        setSatelliteAreaStatus(result.reason === 'NOT_CONFIGURED' ? 'not-configured' : result.reason === 'NO_COVERAGE' ? 'no-coverage' : 'unavailable');
      })
      .catch(() => {
        if (active) setSatelliteAreaStatus('unavailable');
      });
    return () => { active = false; };
  }, [pin]);

  const handleAreaChange = useCallback((value: number) => setDrawnArea(value), []);

  const handlePinChange = useCallback((position: MapPosition) => {
    setPin(position);
    setAddress(`Map pin (${position[0].toFixed(5)}, ${position[1].toFixed(5)})`);
  }, []);

  function chooseLocation(lat: number, lng: number, label: string) {
    setPin([lat, lng]);
    setAddress(label);
    setMapMode('pin');
    setFocusToken((value) => value + 1);
  }

  async function deleteAssessment(id: string) {
    if (!window.confirm('Delete this saved solar assessment?')) return;
    setDeletingId(id);
    setSavedError('');
    try {
      await api(`/solar/assessments/${id}`, { method: 'DELETE' });
      await loadSaved();
    } catch (reason) {
      setSavedError(errorMessage(reason, 'Could not delete the assessment.'));
    } finally {
      setDeletingId('');
    }
  }

  function viewAssessment(item: SavedAssessment) {
    setPin([item.lat, item.lng]);
    const savedPolygon = item.polygon ?? item.inputs.polygon ?? [];
    setVertices(savedPolygon);
    setRoofFinished(savedPolygon.length >= 3);
    setMapMode(savedPolygon.length >= 3 ? 'roof' : 'pin');
    setManualArea(String(item.roofAreaM2));
    setMonthlyConsumption(item.inputs.monthlyConsumptionKwh === undefined ? '' : String(item.inputs.monthlyConsumptionKwh));
    setTariff(String(item.inputs.tariffInrPerKwh ?? 7));
    setAddress(item.address ?? item.label ?? '');
    setFocusToken((value) => value + 1);
    setAutoCalculateToken((value) => value + 1);
    setLoadedMessage(`Loaded “${item.label || item.address || 'saved assessment'}” and refreshed its estimate.`);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  return (
    <div className="space-y-7">
      <header className="max-w-3xl">
        <p className="text-sm font-bold uppercase tracking-[0.18em] text-emerald-700">Explore clean energy</p>
        <h1 className="mt-2 text-3xl font-black tracking-tight text-slate-950 sm:text-4xl">Is rooftop solar right for your home?</h1>
        <p className="mt-3 text-base leading-relaxed text-slate-600">
          Find your home, outline the roof or enter an area, and explore an illustrative solar estimate. No account is needed to calculate.
        </p>
      </header>

      <Card>
        <AddressSearch
          onChoose={(result) => chooseLocation(result.lat, result.lng, result.displayName)}
          onCurrentLocation={(lat, lng) => chooseLocation(lat, lng, 'Current location')}
        />
      </Card>

      <div className="grid items-start gap-5 xl:grid-cols-[minmax(0,1.15fr)_minmax(350px,0.85fr)]">
        <RoofMap
          pin={pin}
          onPinChange={handlePinChange}
          vertices={vertices}
          onVerticesChange={(next) => {
            setVertices(next);
            setRoofFinished(false);
          }}
          mode={mapMode}
          onModeChange={setMapMode}
          focusToken={focusToken}
          finished={roofFinished}
          onFinishedChange={setRoofFinished}
          onAreaChange={handleAreaChange}
        />
        <div className="space-y-5">
          <RoofInputPanel
            pin={pin}
            drawnArea={drawnArea}
            satelliteArea={satelliteArea}
            satelliteAreaStatus={satelliteAreaStatus}
            imageryQuality={imageryQuality}
            imageryDate={imageryDate}
            areaOverride={manualArea}
            onAreaOverrideChange={setManualArea}
            monthlyConsumption={monthlyConsumption}
            onMonthlyConsumptionChange={setMonthlyConsumption}
            tariff={tariff}
            onTariffChange={setTariff}
          />
          {loadedMessage && <p role="status" className="rounded-xl bg-emerald-50 p-3 text-sm text-emerald-900">{loadedMessage}</p>}
        </div>
      </div>

      <SolarResults
        inputs={estimateInputs}
        polygon={vertices}
        address={address}
        canCalculate={canCalculate}
        validationMessage={validationMessage}
        onSaved={() => void loadSaved()}
        autoCalculateToken={autoCalculateToken}
      />

      {user && (
        <section aria-labelledby="saved-assessments-heading">
          <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
            <div>
              <p className="text-sm font-bold uppercase tracking-wide text-emerald-700">Your saved solar plans</p>
              <h2 id="saved-assessments-heading" className="mt-1 text-2xl font-black text-slate-950">My saved assessments</h2>
            </div>
            <button type="button" onClick={() => void loadSaved()} className="rounded-lg px-3 py-2 text-sm font-bold text-emerald-800 hover:bg-emerald-50">Refresh list</button>
          </div>
          {savedError && <p role="alert" className="mb-3 rounded-xl bg-red-50 p-3 text-sm text-red-700">{savedError}</p>}
          {savedLoading ? (
            <div className="flex items-center gap-3 rounded-2xl bg-white p-6 text-sm text-slate-600"><Spinner size={22} />Loading your saved assessments…</div>
          ) : saved.length === 0 ? (
            <Card className="text-sm text-slate-600">Your saved plans will appear here after you calculate and save an assessment.</Card>
          ) : (
            <div className="overflow-x-auto rounded-2xl border border-slate-200 bg-white shadow-sm">
              <table className="w-full min-w-[720px] text-left text-sm">
                <thead className="bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
                  <tr><th className="px-4 py-3">Assessment</th><th className="px-4 py-3">Capacity</th><th className="px-4 py-3">Monthly savings</th><th className="px-4 py-3">Saved</th><th className="px-4 py-3 text-right">Actions</th></tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {saved.map((item) => (
                    <tr key={item.id}>
                      <td className="max-w-[260px] px-4 py-3"><p className="truncate font-semibold text-slate-900">{item.label || item.address || 'Untitled roof'}</p><p className="truncate text-xs text-slate-500">{item.roofAreaM2} m² roof · {item.paybackYears === null ? 'No payback estimate' : `${item.paybackYears.toFixed(1)} year payback`}</p></td>
                      <td className="px-4 py-3 font-semibold">{item.recommendedCapacityKw.toFixed(2)} kW</td>
                      <td className="px-4 py-3 font-semibold">{formatCurrency(item.monthlySavingsInr)}</td>
                      <td className="px-4 py-3 text-slate-600">{new Date(item.createdAt).toLocaleDateString('en-IN')}</td>
                      <td className="px-4 py-3 text-right">
                        <button type="button" onClick={() => viewAssessment(item)} className="rounded-lg px-3 py-2 text-xs font-bold text-emerald-800 hover:bg-emerald-50">View</button>
                        <button type="button" onClick={() => void deleteAssessment(item.id)} disabled={deletingId === item.id} className="rounded-lg px-3 py-2 text-xs font-bold text-red-700 hover:bg-red-50 disabled:opacity-50">{deletingId === item.id ? 'Deleting…' : 'Delete'}</button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      )}

      <aside className="rounded-2xl border border-amber-200 bg-amber-50 p-4 text-sm leading-relaxed text-amber-950">
        <strong>Planning estimate only.</strong> Actual production, installation costs, subsidy eligibility and savings depend on roof structure, shade, local tariffs and current schemes. Confirm with a qualified local solar installer before making a purchase.
      </aside>
    </div>
  );
}
