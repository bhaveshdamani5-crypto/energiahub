'use client';

import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { useAuth } from '@/lib/auth';
import { api, errorMessage } from '@/lib/api';
import { Button } from '../ui/Button';

interface NotificationData {
  pointsTotal: number;
  weeklyPoints: number;
  streakWeeks: number;
  hasReadingThisWeek: boolean;
  recentAwards: { id: string; type: string; points: number; createdAt: string }[];
  recentBadges: { code: string; awardedAt: string }[];
}

interface CommunityNotification {
  id: string;
  title: string;
  message: string;
  href: string;
  readAt: string | null;
  createdAt: string;
}

interface CommunityNotificationData {
  notifications: CommunityNotification[];
  unreadCount: number;
}

const ACTIVE_LINKS = [
  { href: '/dashboard', label: 'Dashboard', enabled: true },
  { href: '/solar', label: 'PM Surya Ghar', enabled: true },
  { href: '/leaderboard', label: 'Leaderboard', enabled: true },
  { href: '/outages', label: 'Outage Map', enabled: true },
  { href: '/learn', label: 'Learn', enabled: true },
  { href: '/marketplace', label: 'Marketplace', enabled: true },
  { href: '/admin', label: 'Admin', enabled: true },
];

export function Navbar() {
  const pathname = usePathname();
  const router = useRouter();
  const { user, logout, loading } = useAuth();
  const [open, setOpen] = useState(false);
  const [updatesOpen, setUpdatesOpen] = useState(false);
  const [updates, setUpdates] = useState<NotificationData | null>(null);
  const [updatesLoading, setUpdatesLoading] = useState(false);
  const [updatesError, setUpdatesError] = useState('');
  const [communityNotifications, setCommunityNotifications] = useState<CommunityNotification[]>([]);
  const [communityUnreadCount, setCommunityUnreadCount] = useState(0);
  const [communityOpen, setCommunityOpen] = useState(false);
  const [communityLoading, setCommunityLoading] = useState(false);
  const [communityError, setCommunityError] = useState('');
  const [markingNotification, setMarkingNotification] = useState('');

  useEffect(() => {
    if (!user) {
      setUpdates(null);
      setUpdatesOpen(false);
      setUpdatesError('');
      return;
    }
    let active = true;
    setUpdatesLoading(true);
    setUpdatesError('');
    api<NotificationData>('/dashboard/notifications')
      .then((data) => { if (active) setUpdates(data); })
      .catch((reason) => { if (active) setUpdatesError(errorMessage(reason, 'Could not load your updates.')); })
      .finally(() => { if (active) setUpdatesLoading(false); });
    return () => { active = false; };
  }, [user]);

  useEffect(() => {
    if (!user) {
      setCommunityNotifications([]);
      setCommunityUnreadCount(0);
      setCommunityOpen(false);
      setCommunityError('');
      return;
    }
    let active = true;
    const loadNotifications = async () => {
      try {
        const data = await api<CommunityNotificationData>('/notifications');
        if (active) {
          setCommunityNotifications(data.notifications);
          setCommunityUnreadCount(data.unreadCount);
          setCommunityError('');
        }
      } catch (reason) {
        if (active) setCommunityError(errorMessage(reason, 'Could not load outage alerts.'));
      } finally {
        if (active) setCommunityLoading(false);
      }
    };
    setCommunityLoading(true);
    void loadNotifications();
    const interval = window.setInterval(() => { void loadNotifications(); }, 30_000);
    return () => {
      active = false;
      window.clearInterval(interval);
    };
  }, [user]);

  async function openCommunityNotification(notification: CommunityNotification) {
    setCommunityOpen(false);
    if (notification.readAt) {
      router.push(notification.href);
      return;
    }
    setMarkingNotification(notification.id);
    setCommunityError('');
    try {
      await api(`/notifications/${notification.id}/read`, { method: 'PATCH', json: {} });
      setCommunityNotifications((items) => items.map((item) => (
        item.id === notification.id ? { ...item, readAt: new Date().toISOString() } : item
      )));
      setCommunityUnreadCount((count) => Math.max(0, count - 1));
      router.push(notification.href);
    } catch (reason) {
      setCommunityError(errorMessage(reason, 'Could not open this outage alert.'));
      setCommunityOpen(true);
    } finally {
      setMarkingNotification('');
    }
  }

  const links = (
    <>
      {ACTIVE_LINKS.map((l) =>
        l.enabled ? (
          <Link
            key={l.href}
            href={l.href}
            onClick={() => setOpen(false)}
            className={`shrink-0 whitespace-nowrap rounded-lg px-3 py-2 text-sm font-medium ${pathname === l.href || (l.href === '/solar' && pathname.startsWith('/solar/')) ? 'bg-emerald-50 text-emerald-700' : 'text-slate-700 hover:bg-slate-100'}`}
          >
            {l.label}
          </Link>
        ) : (
          <span key={l.href} aria-disabled="true" className="flex shrink-0 cursor-not-allowed items-center gap-1 whitespace-nowrap rounded-lg px-3 py-2 text-sm font-medium text-slate-400">
            {l.label}
            <span className="rounded-full bg-slate-100 px-1.5 text-[10px] uppercase text-slate-500">Soon</span>
          </span>
        ),
      )}
    </>
  );

  const authArea = loading ? null : user ? (
    <div className="flex items-center gap-3">
      <span className="text-sm text-slate-600">Hi, {user.name.split(' ')[0]}</span>
      <Button variant="secondary" onClick={logout}>
        Log out
      </Button>
    </div>
  ) : (
    <div className="flex items-center gap-2">
      <Link href="/login" className="rounded-xl px-3 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-100">
        Log in
      </Link>
      <Link href="/register" className="rounded-xl bg-emerald-600 px-3 py-2 text-sm font-semibold text-white hover:bg-emerald-700">
        Sign up
      </Link>
    </div>
  );

  return (
    <header className="sticky top-0 z-40 border-b border-slate-200 bg-white/90 backdrop-blur">
      <div className="mx-auto flex max-w-7xl items-center justify-between gap-4 px-4 py-3">
        <Link href="/" className="flex shrink-0 items-center gap-2 text-lg font-extrabold text-slate-900">
          <span aria-hidden className="text-amber-400">☀</span> Energia<span className="text-emerald-600">Hub</span>
        </Link>
        <nav className="hidden min-w-0 flex-1 items-center gap-1 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden lg:flex" aria-label="Main">
          {links}
        </nav>
        <div className="flex shrink-0 items-center gap-2">
          {user && <div className="relative">
            <button type="button" aria-label="Open your XP, streak, and game updates" aria-expanded={updatesOpen} onClick={() => setUpdatesOpen((value) => !value)} className="relative rounded-xl border border-slate-200 px-3 py-2 text-sm font-bold text-slate-700 hover:bg-emerald-50 hover:text-emerald-800">
              <svg aria-hidden width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="inline-block align-[-3px]"><path d="M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9" /><path d="M10 21h4" /></svg><span className="ml-1 hidden sm:inline">Updates</span>
              {updates && !updates.hasReadingThisWeek && <span className="absolute -right-1 -top-1 h-2.5 w-2.5 rounded-full bg-amber-500 ring-2 ring-white" aria-hidden />}
            </button>
            {updatesOpen && <section aria-label="Your EnergiaHub updates" className="absolute right-0 top-full z-50 mt-2 w-[min(22rem,calc(100vw-2rem))] rounded-2xl border border-slate-200 bg-white p-4 text-left shadow-xl sm:p-5">
              <div className="flex items-start justify-between gap-3">
                <div><p className="text-xs font-bold uppercase tracking-wider text-emerald-700">Your updates</p><h2 className="mt-1 text-lg font-black text-slate-950">XP & streaks</h2></div>
                <button type="button" onClick={() => setUpdatesOpen(false)} aria-label="Close updates" className="rounded-lg px-2 py-1 text-slate-500 hover:bg-slate-100">✕</button>
              </div>
              {updatesLoading && !updates ? <p className="mt-4 text-sm text-slate-500">Loading your latest activity…</p> : updatesError ? <p role="alert" className="mt-4 rounded-lg bg-red-50 p-3 text-sm text-red-700">{updatesError}</p> : updates && <>
                <div className="mt-4 grid grid-cols-3 gap-2">
                  <div className="rounded-xl bg-amber-50 p-3"><p className="text-[10px] font-bold uppercase text-amber-800">XP this week</p><p className="mt-1 text-lg font-black text-slate-950">{updates.weeklyPoints.toLocaleString('en-IN')}</p></div>
                  <div className="rounded-xl bg-slate-50 p-3"><p className="text-[10px] font-bold uppercase text-slate-600">All-time XP</p><p className="mt-1 text-lg font-black text-slate-950">{updates.pointsTotal.toLocaleString('en-IN')}</p></div>
                  <div className="rounded-xl bg-orange-50 p-3"><p className="text-[10px] font-bold uppercase text-orange-800">Reading streak</p><p className="mt-1 text-lg font-black text-slate-950">{updates.streakWeeks} <span className="text-xs font-semibold">wk</span></p></div>
                </div>
                <p className={`mt-3 rounded-xl p-3 text-xs leading-5 ${updates.hasReadingThisWeek ? 'bg-emerald-50 text-emerald-900' : 'bg-amber-50 text-amber-950'}`}>
                  {updates.hasReadingThisWeek ? 'Your meter check-in is logged for this week. Keep the streak going.' : updates.streakWeeks ? 'Reminder: log a meter reading this week to protect your streak.' : 'Start a weekly meter-reading streak with a check-in this week.'}
                </p>
                <p className="mt-3 text-xs leading-5 text-slate-500">XP is awarded for eligible readings, solar assessments, games, and first-attempt quizzes. Badges mark milestones; they do not add XP by themselves.</p>
                {updates.recentAwards.length > 0 && <div className="mt-3">
                  <p className="text-xs font-bold uppercase tracking-wide text-slate-400">Latest XP awards</p>
                  <ul className="mt-1 divide-y divide-slate-100">
                    {updates.recentAwards.slice(0, 3).map((award) => <li key={award.id} className="flex justify-between gap-3 py-1.5 text-xs"><span className="truncate text-slate-600">{award.type.replaceAll('_', ' ').toLowerCase()}</span><strong className="shrink-0 text-emerald-800">+{award.points} XP</strong></li>)}
                  </ul>
                </div>}
                {updates.recentBadges.length > 0 && <p className="mt-2 text-xs text-slate-500">Recent badges: {updates.recentBadges.slice(0, 3).map((badge) => badge.code.replaceAll('_', ' ').toLowerCase()).join(', ')}.</p>}
                <div className="mt-4 flex flex-wrap gap-2">
                  <Link href="/learn" onClick={() => setUpdatesOpen(false)} className="rounded-lg bg-emerald-700 px-3 py-2 text-xs font-bold text-white hover:bg-emerald-800">Play games & quizzes</Link>
                  <Link href="/leaderboard" onClick={() => setUpdatesOpen(false)} className="rounded-lg border border-slate-200 px-3 py-2 text-xs font-bold text-slate-700 hover:bg-slate-50">Weekly leaderboard</Link>
                </div>
              </>}
            </section>}
          </div>}
          {user && <div className="relative">
            <button type="button" aria-label={`Open community outage alerts${communityUnreadCount ? `, ${communityUnreadCount} unread` : ''}`} aria-expanded={communityOpen} onClick={() => setCommunityOpen((value) => !value)} className="relative rounded-xl border border-slate-200 px-3 py-2 text-sm font-bold text-slate-700 hover:bg-emerald-50 hover:text-emerald-800">
              <svg aria-hidden width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="inline-block align-[-3px]"><path d="M4 5h16v14H4z" /><path d="m4 7 8 6 8-6" /></svg><span className="ml-1 hidden sm:inline">Alerts</span>
              {communityUnreadCount > 0 && <span className="absolute -right-1 -top-1 min-w-2.5 rounded-full bg-rose-600 px-1 text-[10px] leading-4 text-white ring-2 ring-white">{communityUnreadCount > 9 ? '9+' : communityUnreadCount}</span>}
            </button>
            {communityOpen && <section aria-label="Community outage alerts" className="absolute right-0 top-full z-50 mt-2 w-[min(22rem,calc(100vw-2rem))] rounded-2xl border border-slate-200 bg-white p-4 text-left shadow-xl sm:p-5">
              <div className="flex items-start justify-between gap-3">
                <div><p className="text-xs font-bold uppercase tracking-wider text-rose-700">Community alerts</p><h2 className="mt-1 text-lg font-black text-slate-950">Outage reports</h2></div>
                <button type="button" onClick={() => setCommunityOpen(false)} aria-label="Close community alerts" className="rounded-lg px-2 py-1 text-slate-500 hover:bg-slate-100">✕</button>
              </div>
              {communityLoading && communityNotifications.length === 0 ? <p className="mt-4 text-sm text-slate-500">Loading outage alerts…</p> : communityError ? <p role="alert" className="mt-4 rounded-lg bg-red-50 p-3 text-sm text-red-700">{communityError}</p> : communityNotifications.length ? (
                <ul className="mt-3 divide-y divide-slate-100">
                  {communityNotifications.map((notification) => (
                    <li key={notification.id}>
                      <button type="button" disabled={markingNotification === notification.id} onClick={() => void openCommunityNotification(notification)} className="w-full rounded-lg px-2 py-3 text-left hover:bg-slate-50 disabled:opacity-60">
                        <span className="flex items-start justify-between gap-2">
                          <strong className="text-sm text-slate-900">{notification.title}</strong>
                          {!notification.readAt && <span className="mt-1 h-2 w-2 shrink-0 rounded-full bg-rose-600" aria-label="Unread" />}
                        </span>
                        <span className="mt-1 block text-xs leading-5 text-slate-600">{notification.message}</span>
                        <span className="mt-1 block text-[11px] text-slate-400">{new Date(notification.createdAt).toLocaleString()}</span>
                      </button>
                    </li>
                  ))}
                </ul>
              ) : <p className="mt-4 text-sm text-slate-600">No outage alerts for your area yet.</p>}
              <Link href="/outages" onClick={() => setCommunityOpen(false)} className="mt-3 inline-flex rounded-lg bg-emerald-700 px-3 py-2 text-xs font-bold text-white hover:bg-emerald-800">Open outage map</Link>
            </section>}
          </div>}
          <div className="hidden shrink-0 lg:block">{authArea}</div>
        </div>
        <button
          className="shrink-0 rounded-lg p-2 text-slate-700 hover:bg-slate-100 lg:hidden"
          aria-label="Toggle menu"
          aria-expanded={open}
          onClick={() => setOpen((o) => !o)}
        >
          <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
            {open ? <path d="M6 6l12 12M18 6L6 18" /> : <path d="M4 6h16M4 12h16M4 18h16" />}
          </svg>
        </button>
      </div>
      {open && (
        <div className="border-t border-slate-200 bg-white px-4 py-3 lg:hidden">
          <nav className="flex flex-col gap-1" aria-label="Mobile">
            {links}
          </nav>
          <div className="mt-3 border-t border-slate-100 pt-3">{authArea}</div>
        </div>
      )}
    </header>
  );
}
