'use client';

import Link from 'next/link';
import Image from 'next/image';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { Card } from '@/components/ui/Card';
import { API_URL, api, errorMessage } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { formatInr, formatNumber } from '@/lib/format';
import { MapPosition } from './RoofMap';

interface EstimateInput {
  lat: number;
  lng: number;
  roofAreaM2: number;
  monthlyConsumptionKwh?: number;
  tariffInrPerKwh?: number;
  costPerKwInr?: number;
  stateCategory?: 'GENERAL' | 'SPECIAL';
}

interface ProjectionRow {
  year: number;
  generationKwh: number;
  savingsInr: number;
  cumulativeSavingsInr: number;
  netPositionInr: number;
}

interface Estimate {
  inputs: EstimateInput;
  peakSunHours: number;
  sunHoursSource: 'NASA_POWER' | 'FALLBACK';
  assumptions: {
    areaPerKwM2: number;
    usableRoofFraction: number;
    performanceRatio: number;
    peakSunHours: number;
    daysPerMonth: number;
    degradationPerYear: number;
    projectionYears: number;
    tariffInrPerKwh: number;
    costPerKwInr: number;
    stateCategory: 'GENERAL' | 'SPECIAL';
    subsidyEnabled: boolean;
    subsidyFirst2KwInrPerKw: number;
    subsidy3rdKwInr: number;
    subsidyMaxInr: number;
    gridEmissionFactorKgPerKwh: number;
    co2PerTreeKgPerYear: number;
  };
  result: {
    usableAreaM2: number;
    maxCapacityKw: number;
    recommendedCapacityKw: number;
    dailyGenerationKwh: number;
    monthlyGenerationKwh: number;
    monthlySavingsInr: number;
    annualSavingsInr: number;
    grossCostInr: number;
    subsidyInr: number;
    netCostInr: number;
    paybackYears: number | null;
    co2AvoidedKgPerYear: number;
    treesEquivalent: number;
    warnings: string[];
    projection: ProjectionRow[];
  };
}

interface GeminiEstimate {
  recommendedCapacityKw: number;
  monthlyGenerationKwh: number;
  monthlySavingsInr: number;
  netCostInr: number;
  paybackYears: number | null;
}

interface Props {
  inputs: EstimateInput | null;
  polygon: MapPosition[];
  address: string;
  canCalculate: boolean;
  validationMessage?: string;
  onSaved: () => void;
  autoCalculateToken?: number;
}

function Stat({ label, value, detail }: { label: string; value: string; detail?: string }) {
  return (
    <Card className="p-4 sm:p-5">
      <p className="text-xs font-bold uppercase tracking-wide text-slate-500">{label}</p>
      <p className="mt-2 text-2xl font-black tracking-tight text-slate-900">{value}</p>
      {detail && <p className="mt-1 text-xs leading-relaxed text-slate-500">{detail}</p>}
    </Card>
  );
}

export function SolarResults({ inputs, polygon, address, canCalculate, validationMessage, onSaved, autoCalculateToken = 0 }: Props) {
  const { user } = useAuth();
  const [estimate, setEstimate] = useState<Estimate | null>(null);
  const [estimateSignature, setEstimateSignature] = useState('');
  const [loading, setLoading] = useState(false);
  const [geminiEstimate, setGeminiEstimate] = useState<GeminiEstimate | null>(null);
  const [geminiConsent, setGeminiConsent] = useState(false);
  const [geminiLoading, setGeminiLoading] = useState(false);
  const [geminiError, setGeminiError] = useState('');
  const [error, setError] = useState('');
  const [label, setLabel] = useState('');
  const [saving, setSaving] = useState(false);
  const [savedMessage, setSavedMessage] = useState('');
  const [savedError, setSavedError] = useState('');
  const [snapshotUrl, setSnapshotUrl] = useState('');
  const [snapshotAvailable, setSnapshotAvailable] = useState(false);
  const [snapshotLoading, setSnapshotLoading] = useState(false);
  const [snapshotError, setSnapshotError] = useState('');
  const [snapshotVisible, setSnapshotVisible] = useState(false);
  const lastAutoCalculateToken = useRef(0);

  const currentSignature = useMemo(() => inputs ? JSON.stringify(inputs) : '', [inputs]);
  const isStale = Boolean(estimate && estimateSignature !== currentSignature);

  const calculate = useCallback(async () => {
    if (!inputs || !canCalculate) return;
    setLoading(true);
    setError('');
    setGeminiEstimate(null);
    setGeminiError('');
    setSavedMessage('');
    setSavedError('');
    try {
      const next = await api<Estimate>('/solar/estimate', { method: 'POST', json: inputs });
      setEstimate(next);
      setEstimateSignature(currentSignature);
    } catch (reason) {
      setError(errorMessage(reason, 'We could not calculate this roof yet.'));
    } finally {
      setLoading(false);
    }
  }, [canCalculate, currentSignature, inputs]);

  useEffect(() => {
    if (autoCalculateToken > 0 && autoCalculateToken !== lastAutoCalculateToken.current) {
      lastAutoCalculateToken.current = autoCalculateToken;
      void calculate();
    }
  }, [autoCalculateToken, calculate]);

  useEffect(() => {
    let active = true;
    let objectUrl = '';
    setSnapshotUrl('');
    setSnapshotAvailable(false);
    setSnapshotError('');
    if (!estimate) return;

    setSnapshotLoading(true);
    const url = `${API_URL}/api/solar/static-map?lat=${estimate.inputs.lat}&lng=${estimate.inputs.lng}&zoom=19`;
    fetch(url, { signal: AbortSignal.timeout(10000) })
      .then(async (response) => {
        if (response.status === 501) return;
        if (!response.ok) throw new Error(`Snapshot request failed (${response.status}).`);
        objectUrl = URL.createObjectURL(await response.blob());
        if (active) {
          setSnapshotUrl(objectUrl);
          setSnapshotAvailable(true);
        }
      })
      .catch((reason: unknown) => {
        if (active) setSnapshotError(errorMessage(reason, 'Google satellite snapshot is unavailable.'));
      })
      .finally(() => {
        if (active) setSnapshotLoading(false);
      });

    return () => {
      active = false;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [estimate]);

  async function saveAssessment() {
    if (!estimate || isStale) return;
    setSaving(true);
    setSavedMessage('');
    setSavedError('');
    try {
      const response = await api<{ assessment: { id: string }; pointsEarned: number }>('/solar/assessments', {
        method: 'POST',
        json: {
          ...estimate.inputs,
          label: label.trim() || undefined,
          address: address || undefined,
          polygon: polygon.length >= 3 ? polygon : undefined,
        },
      });
      setSavedMessage(`Assessment saved${response.pointsEarned ? ` — +${response.pointsEarned} points and Solar Champion badge unlocked!` : '.'}`);
      setLabel('');
      onSaved();
    } catch (reason) {
      setSavedError(errorMessage(reason, 'Could not save this assessment.'));
    } finally {
      setSaving(false);
    }
  }

  function askUrjaAboutEstimate() {
    if (!estimate || isStale) return;
    const message = [
      'Explain my current PM Surya Ghar rooftop solar estimate using only these calculator outputs; do not invent additional figures or promise savings.',
      `Roof area: ${formatNumber(estimate.inputs.roofAreaM2)} m².`,
      `Recommended capacity: ${formatNumber(estimate.result.recommendedCapacityKw)} kW.`,
      `Estimated system cost before central financial assistance: ${formatInr(estimate.result.grossCostInr)}; estimated PM Surya Ghar CFA: ${formatInr(estimate.result.subsidyInr)}; estimated amount after CFA: ${formatInr(estimate.result.netCostInr)}.`,
      `Estimated generation: ${formatNumber(estimate.result.monthlyGenerationKwh)} kWh/month; estimated savings: ${formatInr(estimate.result.monthlySavingsInr)}/month; simple estimated payback: ${estimate.result.paybackYears === null ? 'not available' : `${formatNumber(estimate.result.paybackYears)} years`}.`,
      `Peak sun-hours assumption: ${formatNumber(estimate.peakSunHours)} per day. Explain key uncertainties and what I should verify locally.`,
    ].join(' ');
    window.dispatchEvent(new CustomEvent('urja:compose', { detail: { message } }));
  }

  async function tryGeminiEstimate() {
    if (!estimate || isStale || !geminiConsent) return;
    setGeminiLoading(true);
    setGeminiError('');
    setGeminiEstimate(null);
    try {
      const result = await api<GeminiEstimate>('/solar/gemini-estimate', {
        method: 'POST',
        json: {
          consent: true,
          roofAreaM2: estimate.inputs.roofAreaM2,
          peakSunHours: estimate.peakSunHours,
          monthlyConsumptionKwh: estimate.inputs.monthlyConsumptionKwh,
          tariffInrPerKwh: estimate.assumptions.tariffInrPerKwh,
          costPerKwInr: estimate.assumptions.costPerKwInr,
          stateCategory: estimate.assumptions.stateCategory,
          areaPerKwM2: estimate.assumptions.areaPerKwM2,
          usableRoofFraction: estimate.assumptions.usableRoofFraction,
          performanceRatio: estimate.assumptions.performanceRatio,
          daysPerMonth: estimate.assumptions.daysPerMonth,
          subsidyEnabled: estimate.assumptions.subsidyEnabled,
          subsidyFirst2KwInrPerKw: estimate.assumptions.subsidyFirst2KwInrPerKw,
          subsidy3rdKwInr: estimate.assumptions.subsidy3rdKwInr,
          subsidyMaxInr: estimate.assumptions.subsidyMaxInr,
        },
      });
      setGeminiEstimate(result);
    } catch (reason) {
      setGeminiError(errorMessage(reason, 'Could not get a Gemini estimate. Your standard calculator result is still available.'));
    } finally {
      setGeminiLoading(false);
    }
  }

  const projection = estimate?.result.projection ?? [];
  const breakEvenYear = projection.find((row) => row.netPositionInr >= 0)?.year;
  const marketplaceQuery = estimate ? new URLSearchParams({
    capacityKw: estimate.result.recommendedCapacityKw.toFixed(2),
    estimatedCostInr: Math.round(estimate.result.netCostInr).toString(),
    grossCostInr: Math.round(estimate.result.grossCostInr).toString(),
    centralAssistanceInr: Math.round(estimate.result.subsidyInr).toString(),
    monthlySavingsInr: Math.round(estimate.result.monthlySavingsInr).toString(),
    ...(/bengaluru|bangalore/i.test(address) ? { city: 'Bengaluru' } : {}),
  }).toString() : '';

  return (
    <div className="space-y-5">
      <Card className="print:hidden">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="text-lg font-bold text-slate-900">Estimate your PM Surya Ghar system</h2>
            <p className="mt-1 text-sm text-slate-600">System size is based on your roof and monthly bill units; scheme assistance is shown separately from the editable system cost.</p>
          </div>
          <button type="button" onClick={() => void calculate()} disabled={!canCalculate || loading} className="inline-flex min-h-11 items-center justify-center rounded-xl bg-emerald-700 px-5 py-3 text-sm font-bold text-white shadow-sm transition hover:bg-emerald-800 disabled:cursor-not-allowed disabled:opacity-50">
            {loading ? 'Calculating…' : 'Calculate scheme estimate'}
          </button>
        </div>
        {validationMessage && <p className="mt-3 text-sm text-amber-800">{validationMessage}</p>}
        {error && <p role="alert" className="mt-3 rounded-xl bg-red-50 p-3 text-sm text-red-700">{error}</p>}
      </Card>

      {loading && (
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3" aria-label="Loading solar estimate">
          {Array.from({ length: 6 }, (_, index) => <div key={index} className="h-28 animate-pulse rounded-2xl bg-slate-200" />)}
        </div>
      )}

      {estimate && !loading && (
        <div aria-live="polite" className="space-y-5">
          {isStale && <p role="status" className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">You changed your inputs. Recalculate to update these results before saving.</p>}
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
            <Stat label="Recommended capacity" value={`${formatNumber(estimate.result.recommendedCapacityKw)} kW`} detail={`Maximum for this roof: ${formatNumber(estimate.result.maxCapacityKw)} kW`} />
            <Stat label="Estimated cost after CFA" value={formatInr(estimate.result.netCostInr)} detail={`${formatInr(estimate.result.grossCostInr)} estimated system cost − ${formatInr(estimate.result.subsidyInr)} PM Surya Ghar CFA`} />
            <Stat label="Estimated central assistance" value={formatInr(estimate.result.subsidyInr)} detail={`${estimate.assumptions.stateCategory === 'SPECIAL' ? 'Special-category' : 'General'} state/UT rate; subject to eligibility and approval`} />
            <Stat label="Monthly savings" value={formatInr(estimate.result.monthlySavingsInr)} detail={`${formatNumber(estimate.result.monthlyGenerationKwh)} kWh estimated generation`} />
            <Stat label="Payback period" value={estimate.result.paybackYears === null ? '—' : `${formatNumber(estimate.result.paybackYears)} years`} detail="Simple estimate; actual savings and payback vary." />
            <Stat label="Monthly generation" value={`${formatNumber(estimate.result.monthlyGenerationKwh)} kWh`} detail={`${formatNumber(estimate.result.dailyGenerationKwh)} kWh estimated per day`} />
            <Stat label="CO₂ avoided / year" value={`${formatNumber(estimate.result.co2AvoidedKgPerYear)} kg`} detail={`About ${formatNumber(estimate.result.treesEquivalent)} tree-years equivalent`} />
          </div>

          {estimate.result.warnings.map((warning) => (
            <p key={warning} className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm font-medium text-amber-900" role="status">⚠ {warning}. Check the roof area and monthly electricity use you entered.</p>
          ))}

          <Card className="flex flex-wrap items-center justify-between gap-3 border-emerald-100 bg-emerald-50/60 print:hidden">
            <div><h3 className="font-bold text-slate-900">Want Urja to explain this estimate?</h3><p className="mt-1 text-sm text-slate-600">Urja can walk through the roof area, costs, savings, and assumptions shown here.</p></div>
            <button type="button" onClick={askUrjaAboutEstimate} disabled={isStale} className="rounded-xl bg-emerald-700 px-4 py-2.5 text-sm font-bold text-white hover:bg-emerald-800 disabled:opacity-50">Ask Urja about these results</button>
          </Card>

          {!isStale && <Card className="space-y-4 border-violet-100 bg-violet-50/50 print:hidden">
            <div>
              <h3 className="font-bold text-slate-900">Try an experimental Gemini calculation</h3>
              <p className="mt-1 text-sm text-slate-600">Gemini will independently calculate a second estimate using the same numeric roof and energy assumptions. The normal calculator result remains unchanged.</p>
            </div>
            <label className="flex items-start gap-2 text-sm leading-5 text-slate-700">
              <input type="checkbox" checked={geminiConsent} onChange={(event) => setGeminiConsent(event.target.checked)} className="mt-1 accent-violet-700" />
              <span>I agree to send the roof area and numeric solar assumptions to Google Gemini. No address, coordinates, or images are sent. Gemini can be inaccurate; this is only a test estimate.</span>
            </label>
            <button type="button" onClick={() => void tryGeminiEstimate()} disabled={!geminiConsent || geminiLoading} className="rounded-xl bg-violet-700 px-4 py-2.5 text-sm font-bold text-white hover:bg-violet-800 disabled:cursor-not-allowed disabled:opacity-50">
              {geminiLoading ? 'Asking Gemini…' : 'Get Gemini estimate'}
            </button>
            {geminiError && <p role="alert" className="rounded-xl bg-red-50 p-3 text-sm text-red-700">{geminiError}</p>}
          </Card>}

          {geminiEstimate && !isStale && <Card className="space-y-3">
            <div>
              <p className="text-xs font-bold uppercase tracking-wide text-violet-700">Experimental AI output</p>
              <h3 className="mt-1 text-lg font-black text-slate-950">Gemini vs EnergiaHub calculator</h3>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[560px] text-left text-sm">
                <thead className="bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
                  <tr><th className="px-3 py-2">Metric</th><th className="px-3 py-2">Calculator</th><th className="px-3 py-2">Gemini</th></tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  <tr><th className="px-3 py-2 font-semibold">Recommended capacity</th><td className="px-3 py-2">{formatNumber(estimate.result.recommendedCapacityKw)} kW</td><td className="px-3 py-2">{formatNumber(geminiEstimate.recommendedCapacityKw)} kW</td></tr>
                  <tr><th className="px-3 py-2 font-semibold">Monthly generation</th><td className="px-3 py-2">{formatNumber(estimate.result.monthlyGenerationKwh)} kWh</td><td className="px-3 py-2">{formatNumber(geminiEstimate.monthlyGenerationKwh)} kWh</td></tr>
                  <tr><th className="px-3 py-2 font-semibold">Monthly savings</th><td className="px-3 py-2">{formatInr(estimate.result.monthlySavingsInr)}</td><td className="px-3 py-2">{formatInr(geminiEstimate.monthlySavingsInr)}</td></tr>
                  <tr><th className="px-3 py-2 font-semibold">Net installation cost</th><td className="px-3 py-2">{formatInr(estimate.result.netCostInr)}</td><td className="px-3 py-2">{formatInr(geminiEstimate.netCostInr)}</td></tr>
                  <tr><th className="px-3 py-2 font-semibold">Simple payback</th><td className="px-3 py-2">{estimate.result.paybackYears === null ? '—' : `${formatNumber(estimate.result.paybackYears)} years`}</td><td className="px-3 py-2">{geminiEstimate.paybackYears === null ? '—' : `${formatNumber(geminiEstimate.paybackYears)} years`}</td></tr>
                </tbody>
              </table>
            </div>
            <p className="text-xs leading-5 text-slate-600">Gemini’s figures are experimental and may be incorrect. Use the formula-based scheme calculator for planning; neither result is a contractor quote or guarantee.</p>
          </Card>}

          {!isStale && <Card className="flex flex-wrap items-center justify-between gap-3 border-sky-100 bg-sky-50/60 print:hidden">
            <div><h3 className="font-bold text-slate-900">Compare this scheme plan with installer listings</h3><p className="mt-1 text-sm text-slate-600">Take your consumption-sized system and estimated amount after CFA to the Marketplace to review indicative price ranges.</p></div>
            <Link href={`/marketplace?${marketplaceQuery}`} className="rounded-xl bg-slate-900 px-4 py-2.5 text-sm font-bold text-white hover:bg-slate-800">Compare installer prices</Link>
          </Card>}

          <Card>
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <h3 className="text-lg font-bold text-slate-900">25-year savings outlook</h3>
                <p className="mt-1 text-sm text-slate-500">Estimated savings accumulate against the net installation cost.</p>
              </div>
              {breakEvenYear && <span className="rounded-full bg-emerald-50 px-3 py-1.5 text-xs font-bold text-emerald-800">Estimated break-even: Year {breakEvenYear}</span>}
              {!breakEvenYear && <span className="rounded-full bg-amber-50 px-3 py-1.5 text-xs font-bold text-amber-800">No break-even within 25 years</span>}
            </div>
            <div className="mt-4 h-72 w-full min-w-0">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={projection} margin={{ top: 8, right: 12, bottom: 8, left: 8 }}>
                  <CartesianGrid strokeDasharray="3 3" />
                  <XAxis dataKey="year" tickFormatter={(value: number) => `Y${value}`} />
                  <YAxis width={72} tickFormatter={(value: number) => `₹${Math.round(value / 1000)}k`} />
                  <Tooltip formatter={(value) => formatInr(Number(value))} labelFormatter={(value) => `Year ${value}`} />
                  <Legend />
                  <Area type="monotone" dataKey="cumulativeSavingsInr" name="Cumulative savings" stroke="#059669" fill="#a7f3d0" fillOpacity={0.75} />
                  <Area type="monotone" dataKey="netCostInr" name="Net installation cost" stroke="#f59e0b" fill="#fde68a" fillOpacity={0.18} />
                  {breakEvenYear && <ReferenceLine x={breakEvenYear} stroke="#047857" strokeDasharray="4 4" label={{ value: 'Break-even', position: 'insideTopRight', fill: '#047857', fontSize: 11 }} />}
                </AreaChart>
              </ResponsiveContainer>
            </div>
          </Card>

          <Card>
            <h3 className="text-lg font-bold text-slate-900">Estimated generation by year</h3>
            <p className="mt-1 text-sm text-slate-500">Output gradually reduces by the assumed annual panel degradation.</p>
            <div className="mt-4 h-64 w-full min-w-0">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={projection} margin={{ top: 8, right: 12, bottom: 8, left: 8 }}>
                  <CartesianGrid strokeDasharray="3 3" />
                  <XAxis dataKey="year" tickFormatter={(value: number) => `${value}`} />
                  <YAxis width={64} tickFormatter={(value: number) => `${Math.round(value / 1000)}k`} />
                  <Tooltip formatter={(value) => `${formatNumber(Number(value))} kWh`} labelFormatter={(value) => `Year ${value}`} />
                  <Bar dataKey="generationKwh" name="Generation (kWh)" fill="#0f766e" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </Card>

          <Card>
            <details>
              <summary className="cursor-pointer list-none text-base font-bold text-slate-900 marker:hidden">
                <span className="flex items-center justify-between gap-3">How we calculated this <span aria-hidden className="text-emerald-700">＋</span></span>
              </summary>
              <div className="mt-4 grid gap-3 border-t border-slate-100 pt-4 text-sm sm:grid-cols-2">
                <p>Solar resource: <strong>{formatNumber(estimate.peakSunHours)} peak sun-hours/day</strong> <span className={`ml-1 rounded-full px-2 py-1 text-xs font-bold ${estimate.sunHoursSource === 'NASA_POWER' ? 'bg-emerald-100 text-emerald-800' : 'bg-amber-100 text-amber-800'}`}>{estimate.sunHoursSource === 'NASA_POWER' ? 'NASA POWER' : 'Fallback'}</span></p>
                <p>Usable roof: <strong>{formatNumber(estimate.assumptions.usableRoofFraction * 100)}%</strong> after access and shade allowances.</p>
                <p>Performance ratio: <strong>{formatNumber(estimate.assumptions.performanceRatio * 100)}%</strong> after system losses.</p>
                <p>Panel density: <strong>{formatNumber(estimate.assumptions.areaPerKwM2)} m² per kW</strong> of gross roof.</p>
                <p>Estimated installed cost: <strong>{formatInr(estimate.assumptions.costPerKwInr)} per kW</strong>.</p>
                <p>Tariff: <strong>{formatInr(estimate.assumptions.tariffInrPerKwh)} per kWh</strong>; held constant in this estimate.</p>
                <p>PM Surya Ghar CFA: <strong>{estimate.assumptions.subsidyEnabled ? `${formatInr(estimate.assumptions.subsidyFirst2KwInrPerKw)}/kW on the first 2 kW, ${formatInr(estimate.assumptions.subsidy3rdKwInr)} on the 3rd kW, capped at ${formatInr(estimate.assumptions.subsidyMaxInr)} (${estimate.assumptions.stateCategory === 'SPECIAL' ? 'special-category' : 'general'} rate)` : 'disabled'}</strong>. The estimate is subject to scheme eligibility, DISCOM/vendor process, and official approval.</p>
                <p>Emissions: <strong>{formatNumber(estimate.assumptions.gridEmissionFactorKgPerKwh)} kg CO₂/kWh</strong>; one tree-year is estimated as {formatNumber(estimate.assumptions.co2PerTreeKgPerYear)} kg CO₂.</p>
                <p>Projection: <strong>{estimate.assumptions.projectionYears} years</strong> with {formatNumber(estimate.assumptions.degradationPerYear * 100)}% annual degradation and {estimate.assumptions.daysPerMonth}-day average months.</p>
                <p className="sm:col-span-2 text-xs leading-relaxed text-slate-500">Planning estimate only, not an approved subsidy, quotation, or engineering assessment. The ₹50,000/kW starting system-cost assumption is editable; vendor prices vary. Savings exclude financing, maintenance, taxes and export compensation. Confirm current eligibility, CFA rates, tariffs, roof shading, and actual solar output with the official portal, DISCOM, and a qualified local installer.</p>
              </div>
            </details>
          </Card>

          <Card className="print:hidden">
            <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
              <div className="flex-1">
                {user ? (
                  <>
                    <label htmlFor="assessment-label" className="mb-1 block text-sm font-semibold text-slate-700">Save this assessment</label>
                    <input id="assessment-label" value={label} onChange={(event) => setLabel(event.target.value)} maxLength={100} placeholder="e.g. Our family home" className="w-full rounded-xl border border-slate-300 px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-400 sm:max-w-sm" />
                  </>
                ) : (
                  <p className="text-sm text-slate-600">Want to keep this result? <Link href="/login" className="font-bold text-emerald-700 underline">Log in to save</Link>.</p>
                )}
              </div>
              {user && <button type="button" onClick={() => void saveAssessment()} disabled={saving || isStale} className="rounded-xl bg-slate-900 px-4 py-3 text-sm font-bold text-white hover:bg-slate-800 disabled:opacity-50">{saving ? 'Saving…' : 'Save assessment'}</button>}
              <button type="button" onClick={() => window.print()} className="rounded-xl border border-slate-300 px-4 py-3 text-sm font-bold text-slate-700 hover:bg-slate-50">Print results</button>
            </div>
            {savedMessage && <p role="status" className="mt-3 rounded-xl bg-emerald-50 p-3 text-sm font-medium text-emerald-800">{savedMessage}</p>}
            {savedError && <p role="alert" className="mt-3 rounded-xl bg-red-50 p-3 text-sm text-red-700">{savedError}</p>}
          </Card>

          {snapshotAvailable && snapshotUrl && (
            <Card className="print:hidden">
              <button type="button" onClick={() => setSnapshotVisible((visible) => !visible)} className="text-sm font-bold text-emerald-800 underline">
                {snapshotVisible ? 'Hide roof snapshot' : 'Roof snapshot (Google)'}
              </button>
              {snapshotVisible && <div className="mt-3 overflow-hidden rounded-xl border border-slate-200">
                <Image src={snapshotUrl} width={640} height={400} unoptimized alt="Satellite snapshot for roof location" className="h-auto w-full" />
              </div>}
            </Card>
          )}
          {snapshotLoading && <p className="text-xs text-slate-500 print:hidden">Checking optional satellite snapshot availability…</p>}
          {snapshotError && <p role="status" className="text-xs text-slate-600 print:hidden">{snapshotError}</p>}
        </div>
      )}
    </div>
  );
}
