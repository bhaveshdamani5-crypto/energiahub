'use client';

import Link from 'next/link';
import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { AuthGuard } from '@/components/layout/AuthGuard';
import { MeterScanner } from '@/components/dashboard/MeterScanner';
import { BillTracker } from '@/components/dashboard/BillTracker';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { Spinner } from '@/components/ui/Spinner';
import { api, errorMessage } from '@/lib/api';
import { useAuth } from '@/lib/auth';

interface DashboardSummary {
  hasData: boolean;
  latestReading: { readingKwh: number; readAt: string } | null;
  thisMonth: { kwh: number; avgPerDay: number; days: number; costInr: number; projectedMonthCostInr: number; co2Kg: number };
  lastMonth: { kwh: number; avgPerDay: number; days: number; costInr: number; co2Kg: number };
  changePct: number;
  peers: { scope: 'ward' | 'city' | 'none'; sampleSize: number; avgPerDay: number; differencePct: number };
  dailySeries: { date: string; kwh: number }[];
  weeklySeries: { weekStart: string; kwh: number }[];
  gamification: {
    points: number;
    weeklyPoints: number;
    streakWeeks: number;
    hasReadingThisWeek: boolean;
    rank: { ward: number; city: number };
    badges: { code: string; period: string; awardedAt: string }[];
    recentAwards: { id: string; type: string; points: number; createdAt: string }[];
  };
  tip: string;
}

interface Reading {
  id: string;
  readingKwh: number;
  readAt: string;
  isBaseline: boolean;
  manuallyCorrected: boolean;
}

interface ReadingList {
  readings: Reading[];
  total: number;
}

const BADGES: Record<string, { label: string; description: string; icon: string; tone: string }> = {
  FIRST_READING: { label: 'First reading', description: 'Awarded when you add your first meter reading.', icon: '✦', tone: 'bg-amber-100 text-amber-800' },
  STREAK_4: { label: '4-week streak', description: 'Log a meter reading in four consecutive weeks.', icon: '♨', tone: 'bg-orange-100 text-orange-800' },
  SOLAR_CHAMPION: { label: 'Solar champion', description: 'Complete a rooftop solar assessment.', icon: '☀', tone: 'bg-yellow-100 text-yellow-800' },
  ENERGY_SAVER: { label: 'Energy saver', description: 'Earned for the biggest month-over-month usage reduction.', icon: '↘', tone: 'bg-emerald-100 text-emerald-800' },
};

const number = new Intl.NumberFormat('en-IN', { maximumFractionDigits: 1 });
const currency = new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 0 });

function shortDate(value: string) {
  return new Date(`${value.slice(0, 10)}T12:00:00`).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' });
}

function FullDashboard() {
  const { user } = useAuth();
  const [summary, setSummary] = useState<DashboardSummary | null>(null);
  const [readings, setReadings] = useState<Reading[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [scannerOpen, setScannerOpen] = useState(false);
  const [deletingId, setDeletingId] = useState('');

  const loadDashboard = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const [nextSummary, history] = await Promise.all([api<DashboardSummary>('/dashboard/summary'), api<ReadingList>('/readings?limit=8')]);
      setSummary(nextSummary);
      setReadings(history.readings);
    } catch (reason) {
      setError(errorMessage(reason, 'Could not load your energy dashboard.'));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { void loadDashboard(); }, [loadDashboard]);

  const dailyChart = useMemo(() => summary?.dailySeries.map((row) => ({ ...row, label: shortDate(row.date) })) ?? [], [summary]);
  const weeklyChart = useMemo(() => summary?.weeklySeries.map((row) => ({ ...row, label: shortDate(row.weekStart) })) ?? [], [summary]);

  async function deleteReading(id: string) {
    if (!window.confirm('Delete this reading? Your dashboard totals will be recalculated from the remaining readings.')) return;
    setDeletingId(id);
    try {
      await api(`/readings/${id}`, { method: 'DELETE' });
      await loadDashboard();
    } catch (reason) {
      setError(errorMessage(reason, 'Could not delete the reading.'));
    } finally {
      setDeletingId('');
    }
  }

  if (loading && !summary) {
    return <div className="flex min-h-[50vh] items-center justify-center text-emerald-700"><Spinner size={34} /><span className="ml-3 text-sm font-semibold">Loading your energy story…</span></div>;
  }

  if (error && !summary) {
    return (
      <Card className="mx-auto max-w-xl border-red-100 p-8 text-center">
        <div className="text-4xl" aria-hidden>⚡</div>
        <h1 className="mt-3 text-xl font-black text-slate-950">We couldn’t load your dashboard</h1>
        <p role="alert" className="mt-2 text-sm text-slate-600">{error}</p>
        <Button className="mt-5" onClick={() => void loadDashboard()}>Try again</Button>
      </Card>
    );
  }
  if (!summary) return null;

  const firstName = user?.name.trim().split(/\s+/)[0] || 'there';
  const improving = summary.changePct < 0;
  const trendText = summary.lastMonth.kwh > 0
    ? `${improving ? '↓' : '↑'} ${number.format(Math.abs(summary.changePct))}% vs last month`
    : 'Add another month to compare';

  return (
    <div className="space-y-7 pb-10">
      <section className="relative overflow-hidden rounded-[2rem] bg-slate-950 px-5 py-7 text-white shadow-xl shadow-emerald-950/10 sm:px-8 sm:py-9">
        <div className="pointer-events-none absolute -right-12 -top-20 h-72 w-72 rounded-full bg-emerald-400/20 blur-3xl" />
        <div className="pointer-events-none absolute bottom-0 right-1/4 h-32 w-64 rounded-full bg-lime-300/10 blur-3xl" />
        <div className="relative flex flex-col justify-between gap-6 md:flex-row md:items-end">
          <div>
            <p className="text-xs font-bold uppercase tracking-[0.2em] text-emerald-300">Your energy, made visible</p>
            <h1 className="mt-2 text-3xl font-black tracking-tight sm:text-4xl">Good to see you, {firstName}<span className="text-amber-300">.</span></h1>
            <p className="mt-2 max-w-xl text-sm leading-6 text-slate-300">A little awareness goes a long way. Here’s how your home is using energy.</p>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <div className="flex items-center gap-3 rounded-2xl border border-white/10 bg-white/10 px-4 py-3 backdrop-blur">
              <span className="grid h-10 w-10 place-items-center rounded-xl bg-amber-300/15 text-xl text-amber-300" aria-hidden>✦</span>
              <div><p className="text-xs text-slate-300">All-time XP</p><p className="text-xl font-black tabular-nums">{number.format(summary.gamification.points)}</p></div>
            </div>
            <div className="flex items-center gap-3 rounded-2xl border border-white/10 bg-white/10 px-4 py-3 backdrop-blur">
              <span className="grid h-10 w-10 place-items-center rounded-xl bg-orange-300/15 text-xl text-orange-300" aria-hidden>♨</span>
              <div><p className="text-xs text-slate-300">Weekly streak</p><p className="text-xl font-black tabular-nums">{summary.gamification.streakWeeks} <span className="text-sm font-semibold">weeks</span></p></div>
            </div>
          </div>
        </div>
        <div className="relative mt-6 flex flex-wrap items-center justify-between gap-4 border-t border-white/10 pt-5">
          <div className="flex flex-wrap gap-2" aria-label="Your badges">
            {summary.gamification.badges.length ? summary.gamification.badges.map((badge) => {
              const info = BADGES[badge.code] ?? { label: badge.code.replaceAll('_', ' '), description: 'A community achievement.', icon: '✦', tone: 'bg-slate-100 text-slate-700' };
              return <span key={`${badge.code}-${badge.period}`} title={info.description} className="inline-flex items-center gap-1.5 rounded-full bg-white/10 px-3 py-1.5 text-xs font-bold text-white ring-1 ring-white/15"><span className="text-amber-300">{info.icon}</span>{info.label}</span>;
            }) : <span className="text-sm text-slate-400">Your first badge is one reading away.</span>}
          </div>
          <Link href="/leaderboard" className="text-sm font-bold text-emerald-300 hover:text-emerald-200">See community leaderboard <span aria-hidden>→</span></Link>
        </div>
      </section>

      {error && <p role="alert" className="rounded-xl bg-red-50 px-4 py-3 text-sm text-red-800">{error}</p>}

      {!summary.hasData && (
        <>
          <section className="grid gap-5 lg:grid-cols-[1.05fr_.95fr]">
            <Card className="relative overflow-hidden border-emerald-100 bg-gradient-to-br from-white to-emerald-50/70 p-6 sm:p-8">
              <div className="absolute -right-10 -top-10 h-40 w-40 rounded-full bg-emerald-100/70" />
              <div className="relative">
                <span className="grid h-14 w-14 place-items-center rounded-2xl bg-emerald-600 text-2xl text-white shadow-lg shadow-emerald-600/20" aria-hidden>⚡</span>
                <p className="mt-5 text-xs font-bold uppercase tracking-[0.18em] text-emerald-700">Start with one number</p>
                <h2 className="mt-2 max-w-md text-3xl font-black tracking-tight text-slate-950">Your energy story starts here.</h2>
                <p className="mt-3 max-w-lg text-sm leading-6 text-slate-600">Add the number from your electricity meter. We’ll turn it into a clear picture of your usage, cost and climate impact.</p>
                <Link href="#energy-records" className="mt-6 inline-flex min-h-11 items-center rounded-xl bg-emerald-600 px-4 py-2.5 text-sm font-bold text-white shadow-sm hover:bg-emerald-700">Add your first reading <span aria-hidden className="ml-2">→</span></Link>
              </div>
            </Card>
            <Card className="p-6 sm:p-8">
              <p className="text-xs font-bold uppercase tracking-[0.18em] text-slate-400">Three easy steps</p>
              <ol className="mt-5 space-y-5">
                {[
                  ['01', 'Read your meter', 'Take a photo or type the number shown on your electricity meter.'],
                  ['02', 'Check the number', 'We’ll estimate the reading from your photo. You stay in control before saving.'],
                  ['03', 'See your progress', 'Add another reading later to unlock usage trends and community comparisons.'],
                ].map(([step, title, copy]) => <li key={step} className="flex gap-4"><span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-emerald-50 text-xs font-black text-emerald-700">{step}</span><div><h3 className="font-bold text-slate-900">{title}</h3><p className="mt-1 text-sm leading-5 text-slate-500">{copy}</p></div></li>)}
              </ol>
            </Card>
          </section>
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-emerald-100 bg-emerald-50/60 px-5 py-4">
            <p className="text-sm text-slate-700"><strong className="text-emerald-900">A greener neighbourhood starts at home.</strong> Keep your weekly check-in going.</p>
            <Link href="/leaderboard" className="text-sm font-bold text-emerald-800 hover:underline">View leaderboard →</Link>
          </div>
        </>
      )}

      <section className="grid gap-4 lg:grid-cols-[.8fr_1.2fr]" aria-label="Points and how to earn them">
        <Card className="p-5 sm:p-6">
          <p className="text-xs font-bold uppercase tracking-[0.15em] text-slate-400">Points guide</p>
          <h2 className="mt-1 text-lg font-black text-slate-950">How your points are earned</h2>
          <ul className="mt-4 space-y-3 text-sm leading-5 text-slate-600">
            <li><strong className="text-slate-900">+10</strong> for your first meter reading each local calendar day.</li>
            <li><strong className="text-slate-900">+10</strong> for each newly saved bill month.</li>
            <li><strong className="text-slate-900">+20</strong> saver bonus when a new reading shows a lower daily-use interval than the previous one.</li>
            <li><strong className="text-slate-900">+15</strong> for each saved solar assessment.</li>
            <li><strong className="text-slate-900">+50</strong> on your first four-week reading streak.</li>
            <li><strong className="text-slate-900">GridQuest:</strong> 10 + 5 per correct decision, up to 30 XP per daily mission.</li>
            <li><strong className="text-slate-900">Watt-le:</strong> 30/30/25/20/15/10 XP if solved in 1–6 guesses, 5 if not solved, plus a possible 5-point streak bonus.</li>
            <li><strong className="text-slate-900">Appliance Showdown:</strong> 3 XP per correct answer, plus 10 for a perfect 10-round daily game.</li>
            <li><strong className="text-slate-900">Quizzes:</strong> 10 points per correct answer on your first attempt at each quiz.</li>
            <li>Energy Saver, Solar Champion, and First Reading are achievement badges; they do not add extra points by themselves.</li>
          </ul>
        </Card>
        <Card className="p-5 sm:p-6">
          <div className="flex items-start justify-between gap-3">
            <div><p className="text-xs font-bold uppercase tracking-[0.15em] text-slate-400">Your point history</p><h2 className="mt-1 text-lg font-black text-slate-950">Recent awards</h2></div>
            <span className="rounded-full bg-amber-50 px-3 py-1 text-sm font-black text-amber-800">{number.format(summary.gamification.points)} all-time XP</span>
          </div>
          {summary.gamification.recentAwards.length ? (
            <ul className="mt-4 divide-y divide-slate-100">
              {summary.gamification.recentAwards.map((award) => (
                <li key={award.id} className="flex items-center justify-between gap-3 py-2.5 text-sm">
                  <div><p className="font-semibold text-slate-800">{award.type.replaceAll('_', ' ').toLowerCase()}</p><p className="text-xs text-slate-400">{new Date(award.createdAt).toLocaleDateString('en-IN', { dateStyle: 'medium' })}</p></div>
                  <span className="font-black tabular-nums text-emerald-700">+{number.format(award.points)}</span>
                </li>
              ))}
            </ul>
          ) : <p className="mt-4 rounded-xl bg-slate-50 p-4 text-sm text-slate-500">Earn points by adding a meter reading or saving a new bill month. Ask Urja to explain any award.</p>}
        </Card>
      </section>

      <section id="energy-records" aria-labelledby="energy-records-heading" className="space-y-4 scroll-mt-24">
        <div>
          <p className="text-xs font-bold uppercase tracking-[0.15em] text-emerald-700">One place for your energy data</p>
          <h2 id="energy-records-heading" className="mt-1 text-xl font-black text-slate-950">Bills and meter readings</h2>
          <p className="mt-1 max-w-3xl text-sm leading-5 text-slate-600">Upload a bill photo for that month’s billed units and cost, or add the cumulative number displayed on your meter. They are different measurements and are kept in separate records.</p>
        </div>
        <BillTracker onSaved={() => { void loadDashboard(); }} />
        <Card className="overflow-hidden p-0">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 px-5 py-4 sm:px-6">
            <div><p className="text-xs font-bold uppercase tracking-[0.15em] text-slate-400">Cumulative meter register</p><h3 className="mt-1 text-lg font-black text-slate-950">Meter readings</h3></div>
            <Button onClick={() => setScannerOpen(true)}><span aria-hidden>＋</span> Add a meter reading</Button>
          </div>
          {readings.length ? (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[560px] text-left text-sm">
                <thead className="bg-slate-50 text-xs uppercase tracking-wider text-slate-400"><tr><th className="px-5 py-3 font-bold sm:px-6">Reading</th><th className="px-5 py-3 font-bold">Reading date</th><th className="px-5 py-3 font-bold">Entry</th><th className="px-5 py-3 text-right font-bold sm:px-6">Action</th></tr></thead>
                <tbody className="divide-y divide-slate-100">
                  {readings.map((reading) => <tr key={reading.id} className="hover:bg-slate-50/70">
                    <td className="px-5 py-4 font-bold tabular-nums text-slate-900 sm:px-6">{number.format(reading.readingKwh)} <span className="text-xs font-medium text-slate-400">kWh</span></td>
                    <td className="px-5 py-4 text-slate-600">{new Date(reading.readAt).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' })}</td>
                    <td className="px-5 py-4"><span className="rounded-full bg-slate-100 px-2.5 py-1 text-xs font-semibold text-slate-600">{reading.isBaseline ? 'Baseline' : reading.manuallyCorrected ? 'Corrected' : 'Meter'}</span></td>
                    <td className="px-5 py-4 text-right sm:px-6"><button type="button" disabled={deletingId === reading.id} onClick={() => void deleteReading(reading.id)} className="rounded-lg px-3 py-1.5 text-xs font-bold text-slate-500 hover:bg-red-50 hover:text-red-700 disabled:opacity-50">{deletingId === reading.id ? 'Deleting…' : 'Delete'}</button></td>
                  </tr>)}
                </tbody>
              </table>
            </div>
          ) : <p className="px-5 py-8 text-center text-sm text-slate-500">No meter readings yet. Choose “Add a meter reading” to scan a meter photo with Gemini or enter its value manually.</p>}
        </Card>
      </section>

      {summary.hasData && (
        <>
          <section aria-label="This month's energy stats" className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
            <Stat title="Units this month" value={`${number.format(summary.thisMonth.kwh)} kWh`} caption={`${number.format(summary.thisMonth.avgPerDay)} kWh average per day`} icon="↗" tone="emerald" />
            <Stat title="Cost so far" value={currency.format(summary.thisMonth.costInr)} caption={`Projected ${currency.format(summary.thisMonth.projectedMonthCostInr)} this month`} icon="₹" tone="amber" />
            <Stat title="CO₂ this month" value={`${number.format(summary.thisMonth.co2Kg)} kg`} caption="Estimated from grid electricity" icon="◌" tone="sky" />
            <Stat title="Vs last month" value={summary.lastMonth.kwh ? `${number.format(Math.abs(summary.changePct))}%` : '—'} caption={trendText} icon={summary.lastMonth.kwh ? (improving ? '↓' : '↑') : '↔'} tone={summary.lastMonth.kwh && improving ? 'emerald' : 'violet'} />
          </section>

          <section className="grid gap-4 xl:grid-cols-[1.55fr_.85fr]">
            <Card className="min-w-0 p-4 sm:p-6">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div><p className="text-xs font-bold uppercase tracking-[0.15em] text-slate-400">Daily energy</p><h2 className="mt-1 text-lg font-black text-slate-950">Your consumption rhythm</h2></div>
                <span className="rounded-full bg-emerald-50 px-3 py-1 text-xs font-bold text-emerald-700">Last 60 days</span>
              </div>
              <div className="mt-4 h-64 min-w-0 overflow-hidden">
                <ResponsiveContainer width="100%" height="100%">
                  <AreaChart data={dailyChart} margin={{ top: 10, right: 8, left: -20, bottom: 0 }}>
                    <defs><linearGradient id="energyFill" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor="#10b981" stopOpacity={0.28} /><stop offset="95%" stopColor="#10b981" stopOpacity={0.015} /></linearGradient></defs>
                    <CartesianGrid stroke="#e8eef0" vertical={false} />
                    <XAxis dataKey="label" tick={{ fontSize: 11, fill: '#94a3b8' }} axisLine={false} tickLine={false} minTickGap={28} />
                    <YAxis tick={{ fontSize: 11, fill: '#94a3b8' }} axisLine={false} tickLine={false} />
                    <Tooltip formatter={(value) => [`${number.format(Number(value))} kWh`, 'Consumption']} contentStyle={{ borderRadius: 14, border: '1px solid #e2e8f0', boxShadow: '0 8px 24px #0f172a12' }} />
                    <Area type="monotone" dataKey="kwh" stroke="#059669" strokeWidth={3} fill="url(#energyFill)" activeDot={{ r: 5, fill: '#059669', stroke: '#fff', strokeWidth: 3 }} />
                  </AreaChart>
                </ResponsiveContainer>
              </div>
            </Card>
            <Card className="min-w-0 p-4 sm:p-6">
              <div><p className="text-xs font-bold uppercase tracking-[0.15em] text-slate-400">Your weekly view</p><h2 className="mt-1 text-lg font-black text-slate-950">12-week overview</h2></div>
              <div className="mt-4 h-64 min-w-0 overflow-hidden">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={weeklyChart} margin={{ top: 10, right: 0, left: -24, bottom: 0 }}>
                    <CartesianGrid stroke="#e8eef0" vertical={false} />
                    <XAxis dataKey="label" tick={{ fontSize: 10, fill: '#94a3b8' }} axisLine={false} tickLine={false} interval={2} />
                    <YAxis tick={{ fontSize: 10, fill: '#94a3b8' }} axisLine={false} tickLine={false} />
                    <Tooltip formatter={(value) => [`${number.format(Number(value))} kWh`, 'This week']} contentStyle={{ borderRadius: 14, border: '1px solid #e2e8f0' }} />
                    <Bar dataKey="kwh" fill="#84cc16" radius={[6, 6, 0, 0]} maxBarSize={24} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </Card>
          </section>

          <section className="grid gap-4 lg:grid-cols-[1.1fr_.9fr]">
            <Card className="p-5 sm:p-6">
              <div className="flex items-start justify-between gap-4">
                <div><p className="text-xs font-bold uppercase tracking-[0.15em] text-slate-400">A little nudge</p><h2 className="mt-1 text-lg font-black text-slate-950">One idea for your home</h2></div>
                <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-amber-50 text-xl text-amber-600" aria-hidden>✦</span>
              </div>
              <p className="mt-4 rounded-2xl bg-amber-50/70 px-4 py-4 text-sm leading-6 text-slate-700">{summary.tip}</p>
              <p className="mt-3 text-xs text-slate-400">Your energy costs use illustrative residential tariff slabs. Check your electricity bill for your exact tariff.</p>
            </Card>
            <Card className="p-5 sm:p-6">
              <div className="flex items-start justify-between gap-3">
                <div><p className="text-xs font-bold uppercase tracking-[0.15em] text-slate-400">Community check</p><h2 className="mt-1 text-lg font-black text-slate-950">You vs similar homes</h2></div>
                {summary.peers.scope !== 'none' && <span className="rounded-full bg-sky-50 px-2.5 py-1 text-xs font-bold capitalize text-sky-700">{summary.peers.scope} average</span>}
              </div>
              {summary.peers.scope === 'none' ? (
                <div className="mt-4 flex min-h-28 items-center gap-3 rounded-2xl bg-slate-50 p-4"><span className="text-2xl" aria-hidden>🏘</span><p className="text-sm leading-5 text-slate-600">Not enough neighbours yet. Your anonymous comparison will appear as more households join.</p></div>
              ) : (
                <div className="mt-5 space-y-4">
                  <CompareBar label="Your home" value={summary.thisMonth.avgPerDay} max={Math.max(summary.thisMonth.avgPerDay, summary.peers.avgPerDay)} tone="emerald" />
                  <CompareBar label="Similar homes" value={summary.peers.avgPerDay} max={Math.max(summary.thisMonth.avgPerDay, summary.peers.avgPerDay)} tone="sky" />
                  <p className="text-xs text-slate-400">Based on {summary.peers.sampleSize} households. Individual household usage is never shown.</p>
                </div>
              )}
            </Card>
          </section>
        </>
      )}

      {summary.hasData && <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-emerald-100 bg-emerald-50/60 px-5 py-4">
        <p className="text-sm text-slate-700"><strong className="text-emerald-900">A greener neighbourhood starts at home.</strong> Keep your weekly check-in going.</p>
        <Link href="/leaderboard" className="text-sm font-bold text-emerald-800 hover:underline">View leaderboard →</Link>
      </div>}

      {scannerOpen && <MeterScanner onClose={() => setScannerOpen(false)} onSaved={() => void loadDashboard()} />}
    </div>
  );
}

function Stat({ title, value, caption, icon, tone }: { title: string; value: string; caption: string; icon: string; tone: 'emerald' | 'amber' | 'sky' | 'violet' }) {
  const tones = {
    emerald: 'bg-emerald-50 text-emerald-700 ring-emerald-100',
    amber: 'bg-amber-50 text-amber-700 ring-amber-100',
    sky: 'bg-sky-50 text-sky-700 ring-sky-100',
    violet: 'bg-violet-50 text-violet-700 ring-violet-100',
  };
  return <Card className="p-4 sm:p-5"><div className="flex items-start justify-between gap-3"><p className="text-sm font-semibold text-slate-500">{title}</p><span className={`grid h-9 w-9 place-items-center rounded-xl text-lg font-black ring-1 ${tones[tone]}`}>{icon}</span></div><p className="mt-4 text-2xl font-black tracking-tight text-slate-950 sm:text-3xl">{value}</p><p className="mt-1 min-h-5 text-xs text-slate-500">{caption}</p></Card>;
}

function CompareBar({ label, value, max, tone }: { label: string; value: number; max: number; tone: 'emerald' | 'sky' }) {
  const width = max > 0 ? Math.max(5, (value / max) * 100) : 0;
  return <div><div className="mb-1.5 flex justify-between text-sm"><span className="font-semibold text-slate-700">{label}</span><span className="font-bold tabular-nums text-slate-900">{number.format(value)} kWh/day</span></div><div className="h-3 overflow-hidden rounded-full bg-slate-100"><div className={`h-full rounded-full transition-all ${tone === 'emerald' ? 'bg-emerald-500' : 'bg-sky-400'}`} style={{ width: `${width}%` }} /></div></div>;
}

export default function DashboardPage() {
  return <AuthGuard><FullDashboard /></AuthGuard>;
}
