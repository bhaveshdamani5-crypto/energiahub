'use client';

import Link from 'next/link';
import { useCallback, useEffect, useState } from 'react';
import { AuthGuard } from '@/components/layout/AuthGuard';
import { Card } from '@/components/ui/Card';
import { Spinner } from '@/components/ui/Spinner';
import { api, errorMessage } from '@/lib/api';

interface Leader {
  rank: number;
  name: string;
  ward: string | null;
  points: number;
  badges: number;
  isMe: boolean;
}

interface MyStanding {
  name: string;
  rank: number | null;
  points: number;
  rankedMembers: number;
  isDemoAccount: boolean;
}

const SAMPLE_LEADERBOARD = {
  alltime: [
    { name: 'Aarav M.', points: 1240 },
    { name: 'Ananya R.', points: 980 },
    { name: 'Kabir D.', points: 775 },
  ],
  week: [
    { name: 'Aarav M.', points: 140 },
    { name: 'Ananya R.', points: 110 },
    { name: 'Meera S.', points: 85 },
  ],
};

function LeaderboardContent() {
  const [scope, setScope] = useState<'ward' | 'city'>('city');
  const [period, setPeriod] = useState<'alltime' | 'week'>('alltime');
  const [rows, setRows] = useState<Leader[]>([]);
  const [myStanding, setMyStanding] = useState<MyStanding | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const result = await api<{ leaderboard: Leader[]; myStanding: MyStanding }>(`/leaderboard?scope=${scope}&period=${period}`);
      setRows(result.leaderboard);
      setMyStanding(result.myStanding);
    } catch (reason) {
      setError(errorMessage(reason, 'Could not load the leaderboard.'));
    } finally {
      setLoading(false);
    }
  }, [scope, period]);

  useEffect(() => { void load(); }, [load]);

  return (
    <div className="mx-auto max-w-4xl space-y-6 pb-10">
      <Link href="/dashboard" className="inline-flex items-center gap-2 text-sm font-bold text-emerald-700 hover:text-emerald-900">← Back to dashboard</Link>
      <section className="overflow-hidden rounded-[2rem] bg-gradient-to-br from-emerald-700 via-emerald-800 to-slate-950 px-6 py-8 text-white shadow-xl sm:px-9 sm:py-10">
        <p className="text-xs font-bold uppercase tracking-[0.2em] text-emerald-200">Progress is better together</p>
        <h1 className="mt-2 text-3xl font-black tracking-tight sm:text-4xl">Community leaderboard</h1>
        <p className="mt-2 max-w-xl text-sm leading-6 text-emerald-50/80">
          {period === 'alltime'
            ? 'All-time points reflect awards earned since joining. Switch to this week to see points earned Monday through Sunday (IST).'
            : 'Weekly points reset every Monday (IST). All award types count; zero-score users are left unranked until they earn points.'}
          {' '}Only registered members with earned points are ranked; seeded demo accounts are excluded. Names are shortened for privacy.
        </p>
        <div className="mt-6 flex flex-wrap gap-3">
          <div className="inline-flex rounded-xl bg-black/20 p-1" role="group" aria-label="Leaderboard area">
            <button type="button" onClick={() => setScope('ward')} aria-pressed={scope === 'ward'} className={`rounded-lg px-4 py-2 text-sm font-bold transition ${scope === 'ward' ? 'bg-white text-emerald-900 shadow-sm' : 'text-white/80 hover:bg-white/10'}`}>My ward</button>
            <button type="button" onClick={() => setScope('city')} aria-pressed={scope === 'city'} className={`rounded-lg px-4 py-2 text-sm font-bold transition ${scope === 'city' ? 'bg-white text-emerald-900 shadow-sm' : 'text-white/80 hover:bg-white/10'}`}>My city</button>
          </div>
          <div className="inline-flex rounded-xl bg-black/20 p-1" role="group" aria-label="Leaderboard period">
            <button type="button" onClick={() => setPeriod('alltime')} aria-pressed={period === 'alltime'} className={`rounded-lg px-4 py-2 text-sm font-bold transition ${period === 'alltime' ? 'bg-white text-emerald-900 shadow-sm' : 'text-white/80 hover:bg-white/10'}`}>All time</button>
            <button type="button" onClick={() => setPeriod('week')} aria-pressed={period === 'week'} className={`rounded-lg px-4 py-2 text-sm font-bold transition ${period === 'week' ? 'bg-white text-emerald-900 shadow-sm' : 'text-white/80 hover:bg-white/10'}`}>This week</button>
          </div>
        </div>
      </section>

      {myStanding && (
        <Card className="flex flex-wrap items-center justify-between gap-4 border-emerald-200 bg-emerald-50/70">
          <div>
            <p className="text-xs font-black uppercase tracking-widest text-emerald-800">Your standing</p>
            <p className="mt-1 font-bold text-slate-950">{myStanding.name}</p>
            <p className="text-sm text-slate-600">{myStanding.isDemoAccount
              ? 'Demo account — excluded from member rankings.'
              : myStanding.rank
                ? `Rank #${myStanding.rank} of ${myStanding.rankedMembers} members with points.`
                : 'Not ranked yet — earn points to get a position.'}</p>
          </div>
          {!myStanding.isDemoAccount && (
            <p className="text-right text-xl font-black tabular-nums text-slate-900">{myStanding.points > 0 ? myStanding.points.toLocaleString('en-IN') : 'No points yet'}<span className="ml-1 text-xs font-semibold uppercase tracking-wide text-slate-500">{myStanding.points > 0 ? 'points' : ''}</span></p>
          )}
        </Card>
      )}

      <Card className="overflow-hidden p-0">
        <div className="flex items-center justify-between border-b border-slate-100 px-5 py-4 sm:px-7">
          <div><p className="text-xs font-bold uppercase tracking-[0.15em] text-slate-400">{scope === 'ward' ? 'Neighbourhood' : 'Citywide'} · {period === 'alltime' ? 'All time' : 'This week'}</p><h2 className="mt-1 text-lg font-black text-slate-950">{period === 'alltime' ? 'Community champions' : 'Weekly energy champions'}</h2></div>
          <span className="rounded-full bg-amber-50 px-3 py-1 text-xs font-bold text-amber-800">✦ {period === 'alltime' ? 'Total points' : 'Points this week'}</span>
        </div>
        {loading ? <div className="flex justify-center py-16 text-emerald-700"><Spinner size={30} /></div> : error ? (
          <div className="px-5 py-10 text-center"><p role="alert" className="text-sm text-red-700">{error}</p><button type="button" onClick={() => void load()} className="mt-3 text-sm font-bold text-emerald-700 underline">Try again</button></div>
        ) : rows.length ? (
          <div className="divide-y divide-slate-100">
            {rows.map((row) => <div key={`${row.rank}-${row.name}`} className={`flex items-center gap-3 px-4 py-4 sm:gap-5 sm:px-7 ${row.isMe ? 'bg-emerald-50/80' : 'hover:bg-slate-50/70'}`}>
              <span className={`grid h-10 w-10 shrink-0 place-items-center rounded-xl text-sm font-black ${row.rank === 1 ? 'bg-amber-100 text-amber-800' : row.rank === 2 ? 'bg-slate-200 text-slate-700' : row.rank === 3 ? 'bg-orange-100 text-orange-800' : 'bg-slate-50 text-slate-400'}`}>{row.rank <= 3 ? ['♛', 'Ⅱ', 'Ⅲ'][row.rank - 1] : `#${row.rank}`}</span>
              <div className="min-w-0 flex-1"><div className="flex items-center gap-2"><p className="truncate font-bold text-slate-900">{row.name}</p>{row.isMe && <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-black uppercase tracking-wide text-emerald-800">You</span>}</div><p className="mt-0.5 text-xs text-slate-500">{row.ward ?? 'Community member'} · {row.badges} {row.badges === 1 ? 'badge' : 'badges'}</p></div>
              <div className="text-right"><p className="font-black tabular-nums text-slate-900">{row.points.toLocaleString('en-IN')}</p><p className="text-[10px] font-semibold uppercase tracking-wide text-slate-400">points</p></div>
            </div>)}
          </div>
        ) : <p className="px-6 py-12 text-center text-sm text-slate-500">{myStanding?.isDemoAccount
          ? 'This demo account is excluded. Sign in with a real member account to see an authentic community ranking.'
          : period === 'week'
            ? 'No registered community members have earned points this week yet. Earn points through readings or energy actions; zero-score users are not ranked.'
            : 'No registered community members have earned points yet. Demo seed accounts are not shown; complete energy actions to start the all-time leaderboard.'}</p>}
      </Card>
      {!loading && !error && rows.length < 3 && (
        <Card className="border-dashed border-slate-300 bg-slate-50/80">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="font-bold text-slate-900">Sample leaderboard preview</h2>
            <span className="rounded-full bg-slate-200 px-2.5 py-1 text-[10px] font-black uppercase tracking-wide text-slate-700">Fictional demo data</span>
          </div>
          <p className="mt-1 text-xs leading-5 text-slate-600">These human-style sample names and scores are illustrative only. They are not real members and do not affect your city/ward ranking or your position.</p>
          <ol className="mt-3 grid gap-2 sm:grid-cols-3">
            {SAMPLE_LEADERBOARD[period].map((sample, index) => (
              <li key={`${period}-${sample.name}`} className="rounded-xl bg-white p-3">
                <p className="text-xs font-bold uppercase tracking-wide text-slate-400">Sample #{index + 1}</p>
                <p className="mt-1 font-bold text-slate-900">{sample.name}</p>
                <p className="text-sm font-black tabular-nums text-emerald-800">{sample.points.toLocaleString('en-IN')} points</p>
              </li>
            ))}
          </ol>
        </Card>
      )}
      <p className="text-center text-xs leading-5 text-slate-400">{period === 'alltime' ? 'All-time points include every recorded award. Switch to This week for Monday–Sunday totals (IST).' : 'Weekly points include recorded awards earned Monday–Sunday in IST. Your dashboard points remain your all-time total.'} Emails are never displayed.</p>
    </div>
  );
}

export default function LeaderboardPage() {
  return <AuthGuard><LeaderboardContent /></AuthGuard>;
}
