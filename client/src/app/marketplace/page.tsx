'use client';

import Link from 'next/link';
import { FormEvent, useCallback, useEffect, useState } from 'react';
import { api, errorMessage } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { Card } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';
import { BENGALURU_SOLAR_PROVIDERS } from '@/lib/bengaluruSolarProviders';
import { formatInr, formatNumber } from '@/lib/format';

type InstallerOption = {
  id: string;
  name: string;
};
type GroupBuy = {
  id: string;
  title: string;
  description: string;
  city: string;
  ward: string | null;
  discountPct: number;
  targetHouseholds: number;
  participantCount: number;
  discountUnlocked: boolean;
  hasJoined: boolean;
  installer: { id: string; name: string; verified: boolean } | null;
};

type SolarPlan = {
  capacityKw: number;
  estimatedCostInr: number;
  grossCostInr?: number;
  centralAssistanceInr?: number;
  monthlySavingsInr: number;
};

type SolarMarketGuide = {
  city: string;
  ward: string | null;
  capacityKw: number;
  costPerKwInr: { min: number; max: number };
  grossCostInr: { min: number; max: number };
  netCostAfterAssistanceInr: { min: number; max: number } | null;
  components: Array<{
    name: string;
    shareMinPct: number;
    shareMaxPct: number;
    details: string;
    costInr: { min: number; max: number };
  }>;
  locationFactors: string[];
  quoteChecklist: string[];
};

function SolarProviderIllustration() {
  return (
    <div className="relative flex h-48 items-center justify-center overflow-hidden bg-gradient-to-br from-sky-100 via-emerald-50 to-amber-50">
      <svg viewBox="0 0 360 180" className="h-full w-full" role="img" aria-label="Illustration of rooftop solar panels">
        <circle cx="288" cy="38" r="20" fill="#fbbf24" />
        <path d="M0 130 65 93l53 28 58-43 59 38 47-31 78 49v46H0Z" fill="#bbf7d0" />
        <path d="m75 117 105-66 105 66v63H75Z" fill="#fff" stroke="#64748b" strokeWidth="4" strokeLinejoin="round" />
        <path d="m67 117 113-72 113 72" fill="none" stroke="#475569" strokeWidth="9" strokeLinejoin="round" />
        <path d="m116 90 61-39 62 39-12 25-61-38-38 24Z" fill="#2563eb" stroke="#1e3a8a" strokeWidth="3" strokeLinejoin="round" />
        <path d="m161 65 27 17m-46-2 26 17m-29-24 13 32m40-55 12 33m-31-12 12 34" stroke="#bfdbfe" strokeWidth="2" />
        <rect x="101" y="130" width="38" height="50" rx="2" fill="#dbeafe" stroke="#64748b" strokeWidth="3" />
        <rect x="208" y="132" width="33" height="48" rx="2" fill="#fde68a" stroke="#64748b" strokeWidth="3" />
      </svg>
      <span className="absolute bottom-2 right-2 rounded-full bg-white/90 px-2.5 py-1 text-[10px] font-bold text-slate-600 shadow">Illustration · not a seller photo</span>
    </div>
  );
}

export default function MarketplacePage() {
  const { user } = useAuth();
  const [installers, setInstallers] = useState<InstallerOption[]>([]);
  const [groupBuys, setGroupBuys] = useState<GroupBuy[]>([]);
  const [solarPlan, setSolarPlan] = useState<SolarPlan | null>(null);
  const [solarGuide, setSolarGuide] = useState<SolarMarketGuide | null>(null);
  const [solarGuideConsent, setSolarGuideConsent] = useState(false);
  const [solarGuideLoading, setSolarGuideLoading] = useState(false);
  const [solarGuideError, setSolarGuideError] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [city, setCity] = useState('');
  const [ward, setWard] = useState('');
  const [groupForm, setGroupForm] = useState({ title: '', description: '', city: 'Bengaluru', ward: '', installerId: '' });
  const [groupError, setGroupError] = useState('');
  const [busy, setBusy] = useState('');
  const targetCity = city.trim() || user?.city || 'Bengaluru';
  const targetWard = ward.trim() || user?.ward || '';

  const loadData = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const [installerData, groupData] = await Promise.all([
        api<{ installers: InstallerOption[] }>('/marketplace/installers'),
        api<{ groupBuys: GroupBuy[] }>('/marketplace/group-buys'),
      ]);
      setInstallers(installerData.installers);
      setGroupBuys(groupData.groupBuys);
    } catch (reason) {
      setError(errorMessage(reason, 'Could not load the marketplace.'));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { void loadData(); }, [loadData]);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const capacityKw = Number(params.get('capacityKw'));
    const estimatedCostInr = Number(params.get('estimatedCostInr'));
    const monthlySavingsInr = Number(params.get('monthlySavingsInr'));
    const grossCostInr = Number(params.get('grossCostInr'));
    const centralAssistanceInr = Number(params.get('centralAssistanceInr'));
    const planCity = params.get('city')?.trim() ?? '';
    if (
      Number.isFinite(capacityKw) && capacityKw > 0
      && Number.isFinite(estimatedCostInr) && estimatedCostInr >= 0
      && Number.isFinite(monthlySavingsInr) && monthlySavingsInr >= 0
    ) {
      setSolarPlan({
        capacityKw,
        estimatedCostInr,
        monthlySavingsInr,
        ...(params.has('grossCostInr') && Number.isFinite(grossCostInr) && grossCostInr >= 0 ? { grossCostInr } : {}),
        ...(params.has('centralAssistanceInr') && Number.isFinite(centralAssistanceInr) && centralAssistanceInr >= 0 ? { centralAssistanceInr } : {}),
      });
      if (planCity) setCity(planCity);
    }
  }, []);

  async function generateSolarGuide() {
    if (!solarPlan || !solarGuideConsent || !targetCity) return;
    setSolarGuideLoading(true);
    setSolarGuideError('');
    setSolarGuide(null);
    try {
      const guide = await api<SolarMarketGuide>('/marketplace/solar-guidance', {
        method: 'POST',
        json: {
          consent: true,
          city: targetCity,
          ...(targetWard ? { ward: targetWard } : {}),
          capacityKw: solarPlan.capacityKw,
          ...(solarPlan.grossCostInr === undefined ? {} : { grossCostInr: solarPlan.grossCostInr }),
          ...(solarPlan.centralAssistanceInr === undefined ? {} : { centralAssistanceInr: solarPlan.centralAssistanceInr }),
        },
      });
      setSolarGuide(guide);
    } catch (reason) {
      setSolarGuideError(errorMessage(reason, 'Could not generate local solar cost guidance.'));
    } finally {
      setSolarGuideLoading(false);
    }
  }

  async function createGroupBuy(event: FormEvent) {
    event.preventDefault();
    setGroupError('');
    if (groupForm.title.trim().length < 5) return setGroupError('Enter a group-buy title with at least 5 characters.');
    if (groupForm.description.trim().length < 10) return setGroupError('Add a short description (at least 10 characters).');
    setBusy('create');
    try {
      await api('/marketplace/group-buys', {
        method: 'POST',
        json: {
          title: groupForm.title.trim(),
          description: groupForm.description.trim(),
          city: groupForm.city.trim(),
          ward: groupForm.ward.trim() || undefined,
          installerId: groupForm.installerId || undefined,
        },
      });
      setGroupForm({ title: '', description: '', city: user?.city || 'Bengaluru', ward: user?.ward || '', installerId: '' });
      await loadData();
    } catch (reason) {
      setGroupError(errorMessage(reason, 'Could not create the group buy.'));
    } finally {
      setBusy('');
    }
  }

  async function joinGroup(id: string) {
    setBusy(id);
    setError('');
    try {
      await api(`/marketplace/group-buys/${id}/join`, { method: 'POST', json: {} });
      await loadData();
    } catch (reason) {
      setError(errorMessage(reason, 'Could not join this group buy.'));
    } finally {
      setBusy('');
    }
  }

  async function leaveGroup(id: string) {
    setBusy(id);
    setError('');
    try {
      await api(`/marketplace/group-buys/${id}/join`, { method: 'DELETE' });
      await loadData();
    } catch (reason) {
      setError(errorMessage(reason, 'Could not leave this group buy.'));
    } finally {
      setBusy('');
    }
  }

  return (
    <div className="space-y-7">
      <header className="max-w-3xl">
        <p className="text-sm font-bold uppercase tracking-widest text-emerald-700">Marketplace & group buying</p>
        <h1 className="mt-2 text-3xl font-black text-slate-950">Find a solar installer together</h1>
        <p className="mt-2 text-slate-600">Browse all six Bengaluru solar providers without searching, compare published price references, contact companies directly, and organize a neighborhood group buy. Confirm final quotes and terms directly with each installer.</p>
      </header>

      {error && <Card><p role="alert" className="text-sm text-red-700">{error}</p></Card>}

      <section className="space-y-4">
        <div>
          <p className="text-sm font-bold uppercase tracking-widest text-emerald-700">Bengaluru provider directory</p>
          <h2 className="mt-1 text-xl font-bold">Solar installers and published prices</h2>
          <p className="mt-1 text-sm text-slate-600">All six listings are shown immediately. Published prices are provider-specific references; companies that do not publish fixed prices are marked “Request a quote.”</p>
        </div>
        <div className="grid gap-4 lg:grid-cols-2">
          {BENGALURU_SOLAR_PROVIDERS.map((provider) => (
            <article key={provider.id} className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
              <SolarProviderIllustration />
              <div className="space-y-3 p-5">
                <div>
                  <h3 className="text-lg font-bold text-slate-950">{provider.name}</h3>
                  <p className="mt-1 text-sm text-slate-600">{provider.description}</p>
                </div>
                <p className="text-sm text-slate-700">{provider.address}</p>
                <div className="rounded-xl bg-slate-50 p-3 text-sm">
                  <p className="font-semibold text-slate-800">Price reference</p>
                  <p className="mt-1 text-slate-700">{provider.priceReference}</p>
                  {provider.priceSource && (
                    <a className="mt-2 inline-block font-semibold text-emerald-800 underline" href={provider.priceSource.url} target="_blank" rel="noreferrer">
                      {provider.priceSource.label}
                    </a>
                  )}
                </div>
                <div className="flex flex-wrap gap-x-4 gap-y-2 text-sm font-semibold">
                  <a className="text-emerald-800 underline" href={`tel:${provider.phone.replaceAll(' ', '')}`}>Call {provider.phone}</a>
                  <a className="text-emerald-800 underline" href={provider.website} target="_blank" rel="noreferrer">Contact provider</a>
                  <a className="text-emerald-800 underline" href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(provider.address)}`} target="_blank" rel="noreferrer">View office on map</a>
                  <a className="text-emerald-800 underline" href={provider.photoLink} target="_blank" rel="noreferrer">{provider.photoLinkLabel}</a>
                </div>
              </div>
            </article>
          ))}
        </div>
        <p className="text-xs leading-5 text-slate-500">Sources: each provider’s official website; checked 7 December 2026. These original illustrations are not seller photos; use the photo/project link on each provider’s official site to view its work. Prices are not comparable quotes; verify current service availability, price, subsidy eligibility, and inclusions with the installer. This directory is informational, not an endorsement.</p>
      </section>

      {solarPlan && <Card className="border-emerald-100 bg-emerald-50/60">
        <p className="text-xs font-bold uppercase tracking-wide text-emerald-800">From your PM Surya Ghar estimate</p>
        <h2 className="mt-1 text-lg font-black text-slate-950">Compare listings for your plan</h2>
        <div className="mt-3 grid gap-3 sm:grid-cols-3">
          <p className="rounded-xl bg-white/80 p-3 text-sm text-slate-600">Recommended size<strong className="mt-1 block text-base text-slate-900">{formatNumber(solarPlan.capacityKw)} kW</strong></p>
          <p className="rounded-xl bg-white/80 p-3 text-sm text-slate-600">Estimated net cost<strong className="mt-1 block text-base text-slate-900">{formatInr(solarPlan.estimatedCostInr)}</strong></p>
          <p className="rounded-xl bg-white/80 p-3 text-sm text-slate-600">Estimated monthly savings<strong className="mt-1 block text-base text-slate-900">{formatInr(solarPlan.monthlySavingsInr)}</strong></p>
        </div>
        <p className="mt-3 text-xs leading-5 text-slate-600">Published prices in the directory are provider-specific references, not quotes for this specific roof. Confirm system size, site conditions, inclusions, and final pricing directly with each installer.</p>
      </Card>}

      {solarPlan && <Card className="space-y-4 border-violet-100 bg-violet-50/40">
        <div>
          <p className="text-xs font-bold uppercase tracking-wide text-violet-700">Gemini local budget guide</p>
          <h2 className="mt-1 text-lg font-black text-slate-950">Indicative solar installation costs</h2>
          <p className="mt-1 text-sm leading-5 text-slate-600">Gemini can estimate a Bengaluru/locality cost range and explain likely cost components for your {formatNumber(solarPlan.capacityKw)} kW plan. This is not a live quote or verified market survey; actual prices vary by site and installer.</p>
        </div>
        <label className="flex items-start gap-2 text-sm leading-5 text-slate-700">
          <input type="checkbox" checked={solarGuideConsent} onChange={(event) => setSolarGuideConsent(event.target.checked)} className="mt-1 accent-violet-700" />
          <span>I agree to send the selected city/locality, system size, and calculator cost assumptions to Google Gemini. No exact address, coordinates, bill, or account details are sent.</span>
        </label>
        <div className="grid gap-3 sm:grid-cols-2">
          <Input label="City for cost guide" value={city} onChange={(event) => setCity(event.target.value)} placeholder={user?.city || 'Bengaluru'} />
          <Input label="Locality or ward (optional)" value={ward} onChange={(event) => setWard(event.target.value)} placeholder={user?.ward || 'e.g. Indiranagar'} />
        </div>
        <Button type="button" onClick={() => void generateSolarGuide()} loading={solarGuideLoading} disabled={!solarGuideConsent || !targetCity}>
          Generate location cost guide
        </Button>
        {solarGuideError && <p role="alert" className="rounded-xl bg-red-50 p-3 text-sm text-red-800">{solarGuideError}</p>}
        {solarGuide && (
          <div className="space-y-4 rounded-xl border border-violet-100 bg-white p-4">
            <div>
              <p className="text-xs font-bold uppercase tracking-wide text-violet-700">Unverified AI estimate · {solarGuide.ward ? `${solarGuide.ward}, ` : ''}{solarGuide.city}</p>
              <div className="mt-2 grid gap-3 sm:grid-cols-2">
                <p className="rounded-lg bg-slate-50 p-3 text-sm text-slate-600">Indicative installed cost per kW<strong className="mt-1 block text-base text-slate-950">{formatInr(solarGuide.costPerKwInr.min)}–{formatInr(solarGuide.costPerKwInr.max)}</strong></p>
                <p className="rounded-lg bg-slate-50 p-3 text-sm text-slate-600">Indicative gross installation cost · {formatNumber(solarGuide.capacityKw)} kW<strong className="mt-1 block text-base text-slate-950">{formatInr(solarGuide.grossCostInr.min)}–{formatInr(solarGuide.grossCostInr.max)}</strong></p>
                {solarGuide.netCostAfterAssistanceInr && <p className="rounded-lg bg-slate-50 p-3 text-sm text-slate-600">Range after your calculator’s assistance assumption<strong className="mt-1 block text-base text-slate-950">{formatInr(solarGuide.netCostAfterAssistanceInr.min)}–{formatInr(solarGuide.netCostAfterAssistanceInr.max)}</strong></p>}
                {solarPlan.grossCostInr !== undefined && <p className="rounded-lg bg-slate-50 p-3 text-sm text-slate-600">Your calculator gross-cost estimate<strong className="mt-1 block text-base text-slate-950">{formatInr(solarPlan.grossCostInr)}</strong></p>}
              </div>
            </div>
            <div>
              <h3 className="text-sm font-bold text-slate-900">Indicative cost components</h3>
              <ul className="mt-2 divide-y divide-slate-100">
                {solarGuide.components.map((component) => (
                  <li key={component.name} className="py-2 text-sm">
                    <div className="flex flex-wrap justify-between gap-2">
                      <strong className="text-slate-800">{component.name.replaceAll('_', ' ')}</strong>
                      <span className="font-semibold text-slate-700">{formatInr(component.costInr.min)}–{formatInr(component.costInr.max)} · {component.shareMinPct}–{component.shareMaxPct}%</span>
                    </div>
                    <p className="mt-1 text-xs leading-5 text-slate-600">{component.details}</p>
                  </li>
                ))}
              </ul>
            </div>
            <div className="grid gap-4 md:grid-cols-2">
              <div><h3 className="text-sm font-bold text-slate-900">Location and site factors</h3><ul className="mt-2 list-disc space-y-1 pl-5 text-xs leading-5 text-slate-600">{solarGuide.locationFactors.map((factor, index) => <li key={index}>{factor}</li>)}</ul></div>
              <div><h3 className="text-sm font-bold text-slate-900">Questions for installers</h3><ul className="mt-2 list-disc space-y-1 pl-5 text-xs leading-5 text-slate-600">{solarGuide.quoteChecklist.map((item, index) => <li key={index}>{item}</li>)}</ul></div>
            </div>
            <p className="text-xs leading-5 text-amber-800">AI-generated planning guidance only. It is not a live or verified price list, contractor quote, subsidy approval, or guarantee. Provider prices above are linked to official published sources where available; verify details and quotes directly.</p>
          </div>
        )}
      </Card>}

      <section className="space-y-4">
        <div>
          <h2 className="text-xl font-bold">Community group buys</h2>
          <p className="mt-1 text-sm text-slate-600">Each group is capped at ten households. The discount status changes only when the target is reached.</p>
        </div>
        {groupBuys.length ? (
          <div className="grid gap-4 lg:grid-cols-2">
            {groupBuys.map((group) => (
              <Card key={group.id}>
                <div className="flex flex-wrap justify-between gap-2">
                  <h3 className="font-bold">{group.title}</h3>
                  <span className={`rounded-full px-2.5 py-1 text-xs font-bold ${group.discountUnlocked ? 'bg-emerald-100 text-emerald-800' : 'bg-amber-100 text-amber-900'}`}>
                    {group.discountUnlocked ? `${group.discountPct}% target unlocked` : 'Building group'}
                  </span>
                </div>
                <p className="mt-2 text-sm text-slate-600">{group.description}</p>
                <p className="mt-3 text-xs text-slate-500">{group.city}{group.ward ? ` · ${group.ward}` : ''}{group.installer ? ` · ${group.installer.name}` : ''}</p>
                <div className="mt-3 h-2 overflow-hidden rounded-full bg-slate-100" aria-label={`${group.participantCount} of ${group.targetHouseholds} households joined`}>
                  <div className="h-full rounded-full bg-emerald-600" style={{ width: `${Math.min(100, group.participantCount / group.targetHouseholds * 100)}%` }} />
                </div>
                <p className="mt-1 text-xs text-slate-600">{group.participantCount} / {group.targetHouseholds} households joined · {group.discountPct}% target discount</p>
                {user ? (
                  <div className="mt-3 flex gap-2">
                    <Button onClick={() => void joinGroup(group.id)} disabled={group.discountUnlocked || group.hasJoined || busy === group.id} loading={busy === group.id}>{group.hasJoined ? 'Joined' : group.discountUnlocked ? 'Target reached' : 'Join group'}</Button>
                    {group.hasJoined && !group.discountUnlocked && <Button variant="secondary" onClick={() => void leaveGroup(group.id)} loading={busy === group.id}>Leave</Button>}
                  </div>
                ) : <p className="mt-3 text-sm text-slate-600"><Link href="/login" className="font-semibold text-emerald-700 underline">Log in</Link> to join or start a group buy.</p>}
              </Card>
            ))}
          </div>
        ) : <Card>{loading ? 'Loading community group buys…' : 'No open group buys yet. Start one for your neighborhood.'}</Card>}
      </section>

      {user && (
        <Card>
          <h2 className="text-lg font-bold">Start a group buy</h2>
          <form onSubmit={(event) => void createGroupBuy(event)} className="mt-3 grid gap-3 md:grid-cols-2">
            <Input label="Group title" value={groupForm.title} maxLength={120} onChange={(event) => setGroupForm({ ...groupForm, title: event.target.value })} />
            <Input label="City" value={groupForm.city} maxLength={80} onChange={(event) => setGroupForm({ ...groupForm, city: event.target.value })} />
            <Input label="Ward (optional)" value={groupForm.ward} maxLength={80} onChange={(event) => setGroupForm({ ...groupForm, ward: event.target.value })} />
            <label className="block text-sm font-medium text-slate-700">Installer (optional)
              <select value={groupForm.installerId} onChange={(event) => setGroupForm({ ...groupForm, installerId: event.target.value })} className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5">
                <option value="">Choose later</option>
                {installers.map((installer) => <option key={installer.id} value={installer.id}>{installer.name}</option>)}
              </select>
            </label>
            <label className="md:col-span-2 text-sm font-medium text-slate-700">Description
              <textarea value={groupForm.description} onChange={(event) => setGroupForm({ ...groupForm, description: event.target.value })} maxLength={1500} rows={3} className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2.5" />
            </label>
            {groupError && <p role="alert" className="md:col-span-2 text-sm text-red-700">{groupError}</p>}
            <div className="md:col-span-2"><Button type="submit" loading={busy === 'create'}>Create 10-household group</Button></div>
          </form>
        </Card>
      )}
    </div>
  );
}
