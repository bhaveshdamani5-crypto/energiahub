'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useState } from 'react';
import { useAuth } from '@/lib/auth';
import { Button } from '../ui/Button';

const ACTIVE_LINKS = [
  { href: '/dashboard', label: 'Dashboard', enabled: true },
  { href: '/solar', label: 'Solar Calculator', enabled: true },
  { href: '/vpp', label: 'VPP Map', enabled: false },
  { href: '/leaderboard', label: 'Leaderboard', enabled: true },
];
const SOON_LINKS = ['Outage Map', 'Learn', 'Marketplace', 'Admin'];

export function Navbar() {
  const pathname = usePathname();
  const { user, logout, loading } = useAuth();
  const [open, setOpen] = useState(false);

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
      {SOON_LINKS.map((label) => (
        <span key={label} aria-disabled="true" className="flex shrink-0 cursor-not-allowed items-center gap-1 whitespace-nowrap rounded-lg px-3 py-2 text-sm font-medium text-slate-400">
          {label}
          <span className="rounded-full bg-slate-100 px-1.5 text-[10px] uppercase text-slate-500">Soon</span>
        </span>
      ))}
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
        <div className="hidden shrink-0 lg:block">{authArea}</div>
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
