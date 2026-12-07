import Link from 'next/link';
import { Card } from '@/components/ui/Card';

const pillars = [
  { title: 'SEE', icon: '👁', text: 'See energy use, report outages and learn through multilingual quizzes.', status: 'Dashboard · Outage Map · Learn', href: '/dashboard', action: 'Explore your dashboard' },
  { title: 'ACT', icon: '☀', text: 'Estimate PM Surya Ghar assistance and compare community installer listings.', status: 'PM Surya Ghar · Marketplace', href: '/solar', action: 'Check solar scheme support' },
  { title: 'TOGETHER', icon: '🤝', text: 'Compare installer offers and explore group-buy options with your neighbours.', status: 'Installer Marketplace', href: '/marketplace', action: 'Explore group buys' },
];

export default function Home() {
  return (
    <div className="space-y-12">
      <section className="rounded-3xl bg-gradient-to-br from-emerald-600 to-emerald-800 px-6 py-14 text-center text-white sm:px-12">
        <p className="mb-3 text-sm font-semibold uppercase tracking-widest text-amber-300">Community Renewable Energy Portal</p>
        <h1 className="text-4xl font-extrabold sm:text-6xl">
          SEE <span className="text-amber-300">·</span> ACT <span className="text-amber-300">·</span> TOGETHER
        </h1>
        <p className="mx-auto mt-5 max-w-2xl text-lg text-emerald-50">
          EnergiaHub helps families understand their electricity use, explore rooftop solar and take action together — turning energy awareness into real,
          measurable change.
        </p>
        <div className="mt-8 flex flex-wrap justify-center gap-3">
          <Link href="/register" className="rounded-xl bg-amber-400 px-6 py-3 font-semibold text-slate-900 hover:bg-amber-300">
            Get started
          </Link>
          <Link href="/login" className="rounded-xl border border-white/40 px-6 py-3 font-semibold text-white hover:bg-white/10">
            Log in
          </Link>
          <Link href="/solar" className="rounded-xl border border-amber-300/70 px-6 py-3 font-semibold text-amber-100 hover:bg-white/10">
            Explore rooftop solar
          </Link>
        </div>
      </section>

      <section className="grid gap-4 md:grid-cols-3" aria-label="How it works">
        {pillars.map((p) => (
          <Card key={p.title}>
            <div className="text-3xl" aria-hidden>
              {p.icon}
            </div>
            <h2 className="mt-2 text-xl font-bold">{p.title}</h2>
            <p className="mt-1 text-slate-600">{p.text}</p>
            <p className="mt-3 text-xs font-medium text-slate-400">{p.status}</p>
            <Link href={p.href} className="mt-4 inline-flex text-sm font-bold text-emerald-700 hover:text-emerald-800">{p.action} →</Link>
          </Card>
        ))}
      </section>
    </div>
  );
}
