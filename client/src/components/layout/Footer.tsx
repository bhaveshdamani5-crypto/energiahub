export function Footer() {
  return (
    <footer className="mt-16 border-t border-slate-200 bg-white">
      <div className="mx-auto flex max-w-7xl flex-col items-center justify-between gap-3 px-4 py-6 text-sm text-slate-500 sm:flex-row">
        <p>EnergiaHub — Community Renewable Energy Awareness &amp; Management Portal</p>
        <div className="flex gap-2">
          <span className="rounded-full bg-amber-100 px-3 py-1 text-xs font-semibold text-amber-800">SDG 7</span>
          <span className="rounded-full bg-orange-100 px-3 py-1 text-xs font-semibold text-orange-800">SDG 11</span>
          <span className="rounded-full bg-emerald-100 px-3 py-1 text-xs font-semibold text-emerald-800">SDG 13</span>
        </div>
      </div>
    </footer>
  );
}
