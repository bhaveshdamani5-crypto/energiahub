'use client';

import dynamic from 'next/dynamic';
import { FormEvent, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { api, errorMessage } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { AddressSearch } from '@/components/solar/AddressSearch';
import type { OutageReport } from '@/components/outages/OutageMap';

const OutageMap = dynamic(() => import('@/components/outages/OutageMap'), {
  ssr: false,
  loading: () => <div className="h-[360px] animate-pulse rounded-xl bg-slate-200 sm:h-[440px]" aria-label="Loading outage map" />,
});

const PAGE_SIZE = 12;
const categories = [
  { value: 'POWER_OUTAGE', label: 'Power outage' },
  { value: 'PLANNED_MAINTENANCE', label: 'Planned maintenance' },
  { value: 'VOLTAGE_ISSUE', label: 'Voltage issue' },
  { value: 'DAMAGED_INFRASTRUCTURE', label: 'Damaged infrastructure' },
  { value: 'OTHER', label: 'Other' },
];
const severities = [
  { value: 'LOW', label: 'Low' },
  { value: 'MODERATE', label: 'Moderate' },
  { value: 'HIGH', label: 'High' },
  { value: 'CRITICAL', label: 'Critical' },
];
const LOCALITY_RADIUS_KM = 5;

type ReverseAddress = {
  displayName: string;
  ward?: string;
  suburb?: string;
  city?: string;
};

function formatDate(value: string) {
  return new Date(value).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' });
}

function labelFor(options: { value: string; label: string }[], value: string) {
  return options.find((option) => option.value === value)?.label ?? value.replaceAll('_', ' ');
}

export default function OutagesPage() {
  const { user, loading: authLoading } = useAuth();
  const [reports, setReports] = useState<OutageReport[]>([]);
  const [myReportIds, setMyReportIds] = useState<Set<string>>(new Set());
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [refreshKey, setRefreshKey] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [selectedLocation, setSelectedLocation] = useState<[number, number]>([12.9716, 77.5946]);
  const [locationLabel, setLocationLabel] = useState('Bengaluru');
  const [nearbyReports, setNearbyReports] = useState<OutageReport[]>([]);
  const [nearbyTotal, setNearbyTotal] = useState(0);
  const [nearbyLoading, setNearbyLoading] = useState(true);
  const [nearbyError, setNearbyError] = useState('');
  const [description, setDescription] = useState('');
  const [category, setCategory] = useState('POWER_OUTAGE');
  const [severity, setSeverity] = useState('MODERATE');
  const [ward, setWard] = useState('');
  const [street, setStreet] = useState('');
  const [locationMessage, setLocationMessage] = useState('');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editDescription, setEditDescription] = useState('');
  const [savingId, setSavingId] = useState<string | null>(null);
  const locationLookupId = useRef(0);

  const loadReports = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const [publicData, mineData] = await Promise.all([
        api<{ reports: OutageReport[]; totalPages: number }>(`/outages?page=${page}&pageSize=${PAGE_SIZE}`),
        user ? api<{ reports: OutageReport[] }>('/outages/mine') : Promise.resolve({ reports: [] }),
      ]);
      setReports(publicData.reports);
      setTotalPages(Math.max(publicData.totalPages, 1));
      setMyReportIds(new Set(mineData.reports.map((report) => report.id)));
    } catch (reason) {
      setError(errorMessage(reason, 'Unable to load outage reports.'));
    } finally {
      setLoading(false);
    }
  }, [page, user]);

  useEffect(() => {
    if (!authLoading) void loadReports();
  }, [authLoading, loadReports, refreshKey]);

  useEffect(() => {
    let active = true;
    const [lat, lng] = selectedLocation;
    const params = new URLSearchParams({
      lat: String(lat),
      lng: String(lng),
      radiusKm: String(LOCALITY_RADIUS_KM),
      pageSize: '100',
    });
    setNearbyLoading(true);
    setNearbyError('');
    api<{ reports: OutageReport[]; total: number }>(`/outages?${params}`)
      .then((data) => {
        if (!active) return;
        setNearbyReports(data.reports);
        setNearbyTotal(data.total);
      })
      .catch((reason) => {
        if (active) setNearbyError(errorMessage(reason, 'Could not load reports near this location.'));
      })
      .finally(() => {
        if (active) setNearbyLoading(false);
      });
    return () => { active = false; };
  }, [refreshKey, selectedLocation]);

  const canSubmit = useMemo(() => Boolean(user) && !authLoading, [authLoading, user]);

  function chooseLocation(lat: number, lng: number, label?: string) {
    locationLookupId.current += 1;
    const lookupId = locationLookupId.current;
    const fallbackLabel = label ?? `${lat.toFixed(5)}, ${lng.toFixed(5)}`;
    setSelectedLocation([lat, lng]);
    setLocationLabel(fallbackLabel);
    setLocationMessage(label ? `Report pin moved to ${label}` : 'Looking up this locality…');
    void api<ReverseAddress>(`/geo/reverse?lat=${lat}&lng=${lng}`)
      .then((address) => {
        if (lookupId !== locationLookupId.current) return;
        const locality = [address.suburb ?? address.ward, address.city].filter(Boolean).join(', ');
        setLocationLabel(locality || label || address.displayName || fallbackLabel);
        setLocationMessage(`Showing outage reports near ${locality || address.displayName || fallbackLabel}.`);
        setWard(address.suburb ?? address.ward ?? '');
      })
      .catch((reason) => {
        if (lookupId !== locationLookupId.current) return;
        setLocationMessage(`${errorMessage(reason, 'Could not resolve this locality.')} Nearby reports are still searched by map location.`);
      });
  }

  function chooseMapLocation(location: [number, number]) {
    chooseLocation(location[0], location[1]);
  }

  async function submitReport(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSubmitting(true);
    setError('');
    setSuccess('');
    try {
      await api<{ report: OutageReport }>('/outages', {
        method: 'POST',
        json: {
          description,
          category,
          severity,
          lat: selectedLocation[0],
          lng: selectedLocation[1],
          ward: ward.trim() || null,
          street: street.trim() || null,
        },
      });
      setDescription('');
      setCategory('POWER_OUTAGE');
      setSeverity('MODERATE');
      setWard('');
      setStreet('');
      setPage(1);
      setSuccess('Your outage report was submitted and is visible on the community map.');
      if (page === 1) setRefreshKey((key) => key + 1);
    } catch (reason) {
      setError(errorMessage(reason, 'Unable to submit your report.'));
    } finally {
      setSubmitting(false);
    }
  }

  async function updateReport(id: string, update: { status?: string; description?: string }) {
    setSavingId(id);
    setError('');
    try {
      const result = await api<{ report: OutageReport }>(`/outages/${id}`, { method: 'PATCH', json: update });
      setReports((items) => items.map((item) => (item.id === id ? result.report : item)));
      setNearbyReports((items) => items.map((item) => (item.id === id ? result.report : item)));
      setMyReportIds((ids) => new Set(ids).add(id));
      setEditingId(null);
    } catch (reason) {
      setError(errorMessage(reason, 'Unable to update this report.'));
    } finally {
      setSavingId(null);
    }
  }

  async function downloadMonthlyReport() {
    setError('');
    try {
      const data = await api<{ reports: OutageReport[] }>('/outages?page=1&pageSize=50');
      const { jsPDF } = await import('jspdf');
      const document = new jsPDF();
      document.setFontSize(18);
      document.text('EnergiaHub — Community outage report', 16, 20);
      document.setFontSize(10);
      document.text(`Active reports and resolved reports from the last 30 days · ${new Date().toLocaleDateString()}`, 16, 28);
      let y = 42;
      for (const report of data.reports) {
        const heading = `${report.status} · ${report.severity} · ${labelFor(categories, report.category)}`;
        const description = document.splitTextToSize(report.description, 178);
        const location = `${[report.street, report.ward].filter(Boolean).join(', ') || 'Location not specified'} · Reported ${formatDate(report.startedAt)}`;
        const blockHeight = 8 + description.length * 5 + 6 + 8;
        if (y + blockHeight > 280) {
          document.addPage();
          y = 20;
        }
        document.setFontSize(12);
        document.text(heading, 16, y);
        y += 7;
        document.setFontSize(10);
        document.text(description, 16, y);
        y += description.length * 5 + 4;
        document.setTextColor(90);
        document.text(document.splitTextToSize(location, 178), 16, y);
        document.setTextColor(0);
        y += 12;
      }
      if (data.reports.length === 0) document.text('No active or recent outage reports.', 16, y);
      document.save(`energiahub-outages-${new Date().toISOString().slice(0, 7)}.pdf`);
    } catch (reason) {
      setError(errorMessage(reason, 'Unable to download the monthly report.'));
    }
  }

  const selectedCoords = `${selectedLocation[0].toFixed(5)}, ${selectedLocation[1].toFixed(5)}`;

  return (
    <div className="space-y-8">
      <header className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-sm font-semibold uppercase tracking-wide text-emerald-700">Community energy</p>
          <h1 className="mt-1 text-3xl font-bold tracking-tight text-slate-900">Community outage map</h1>
          <p className="mt-2 max-w-2xl text-slate-600">
            Share a local power issue, find active reports nearby, and keep neighbors informed.
          </p>
        </div>
        <button
          type="button"
          onClick={downloadMonthlyReport}
          className="print:hidden rounded-lg border border-slate-300 bg-white px-4 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50"
        >
          Download monthly PDF
        </button>
      </header>

      {error && (
        <div role="alert" className="rounded-lg border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800">
          {error}
          <button type="button" className="ml-3 font-semibold underline" onClick={() => void loadReports()}>
            Try again
          </button>
        </div>
      )}
      {success && (
        <div role="status" className="rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800">
          {success}
        </div>
      )}

      <section className="grid gap-6 lg:grid-cols-[minmax(0,1.5fr)_minmax(320px,0.8fr)]">
        <div className="space-y-3">
          <AddressSearch
            searchContext="BENGALURU"
            label="Find an outage location"
            placeholder="Search a street, neighbourhood, landmark, or address"
            hint="Choose an address, use your device location, or click the map to place the report pin."
            onChoose={(result) => {
              chooseLocation(result.lat, result.lng, result.displayName);
            }}
            onCurrentLocation={(lat, lng) => {
              chooseLocation(lat, lng, 'Your current location');
            }}
          />
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-lg font-semibold text-slate-900">Live community map</h2>
              <p className="text-sm text-slate-500">Search, use your location, or select any point to place a report pin.</p>
            </div>
            <div className="flex flex-wrap gap-3 text-xs text-slate-600" aria-label="Severity legend">
              {[
                ['bg-green-600', 'Low'],
                ['bg-yellow-500', 'Moderate'],
                ['bg-orange-500', 'High'],
                ['bg-red-600', 'Critical'],
              ].map(([color, label]) => (
                <span key={label} className="inline-flex items-center gap-1.5">
                  <span className={`h-3 w-3 rounded-full ${color}`} />
                  {label}
                </span>
              ))}
            </div>
          </div>
          <OutageMap reports={nearbyReports} selectedLocation={selectedLocation} onLocationSelect={chooseMapLocation} />
          <div className="rounded-xl border border-slate-200 bg-white p-4" aria-live="polite">
            <h3 className="font-semibold text-slate-900">Reported issues near {locationLabel}</h3>
            <p className="mt-1 text-xs text-slate-500">Reports within approximately {LOCALITY_RADIUS_KM} km of the selected map location.</p>
            {nearbyLoading ? <p role="status" className="mt-3 text-sm text-slate-600">Loading local outage reports…</p>
              : nearbyError ? <p role="alert" className="mt-3 text-sm text-red-700">{nearbyError}</p>
                : nearbyReports.length ? (
                  <>
                    {nearbyTotal > nearbyReports.length && <p className="mt-2 text-xs text-amber-800">Showing {nearbyReports.length} of {nearbyTotal} nearby reports.</p>}
                    <ul className="mt-3 divide-y divide-slate-100">
                      {nearbyReports.map((report) => (
                        <li key={report.id} className="py-3">
                          <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">{labelFor(categories, report.category)} · {labelFor(severities, report.severity)} · {report.status}</p>
                          <p className="mt-1 text-sm leading-5 text-slate-800">{report.description}</p>
                          <p className="mt-1 text-xs text-slate-500">{[report.street, report.ward].filter(Boolean).join(', ') || 'Locality not specified'} · {formatDate(report.startedAt)}</p>
                        </li>
                      ))}
                    </ul>
                  </>
                ) : <p className="mt-3 text-sm text-slate-600">No active or recent outage issues are reported in this area yet.</p>}
          </div>
          <p className="text-xs text-slate-500">Map data © OpenStreetMap contributors. Marker size and color reflect report severity.</p>
        </div>

        <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <div className="flex items-start justify-between gap-3">
            <div>
              <h2 className="text-lg font-semibold text-slate-900">Report an outage</h2>
              <p className="mt-1 text-sm text-slate-600">Help neighbors and response teams understand what is happening.</p>
            </div>
            <span className="rounded-full bg-emerald-50 px-2.5 py-1 text-xs font-semibold text-emerald-800">Community</span>
          </div>

          {!canSubmit ? (
            <div className="mt-5 rounded-lg bg-slate-50 p-4 text-sm text-slate-600">
              {authLoading ? 'Checking your account…' : 'Log in to submit an outage report.'}
            </div>
          ) : (
            <form onSubmit={submitReport} className="mt-5 space-y-4">
              <div>
                <label htmlFor="outage-description" className="mb-1.5 block text-sm font-medium text-slate-700">What is happening?</label>
                <textarea
                  id="outage-description"
                  required
                  minLength={8}
                  maxLength={500}
                  value={description}
                  onChange={(event) => setDescription(event.target.value)}
                  rows={3}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm outline-none focus:border-emerald-600 focus:ring-2 focus:ring-emerald-100"
                  placeholder="Describe the outage or issue…"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label htmlFor="outage-category" className="mb-1.5 block text-sm font-medium text-slate-700">Category</label>
                  <select id="outage-category" value={category} onChange={(event) => setCategory(event.target.value)} className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-sm">
                    {categories.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
                  </select>
                </div>
                <div>
                  <label htmlFor="outage-severity" className="mb-1.5 block text-sm font-medium text-slate-700">Severity</label>
                  <select id="outage-severity" value={severity} onChange={(event) => setSeverity(event.target.value)} className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-sm">
                    {severities.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
                  </select>
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label htmlFor="outage-ward" className="mb-1.5 block text-sm font-medium text-slate-700">Locality / ward</label>
                  <input id="outage-ward" maxLength={80} value={ward} onChange={(event) => setWard(event.target.value)} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" placeholder="Optional" />
                </div>
                <div>
                  <label htmlFor="outage-street" className="mb-1.5 block text-sm font-medium text-slate-700">Street</label>
                  <input id="outage-street" maxLength={120} value={street} onChange={(event) => setStreet(event.target.value)} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" placeholder="Optional" />
                </div>
              </div>
              <div className="rounded-lg bg-slate-50 p-3">
                <div>
                  <p className="text-sm font-medium text-slate-700">Report location</p>
                  <p className="mt-0.5 font-mono text-xs text-slate-500">{selectedCoords}</p>
                </div>
                {locationMessage && <p role="status" className="mt-2 text-xs text-slate-600">{locationMessage}</p>}
                <p className="mt-2 text-xs text-slate-500">Change the pin with address search, the location button, or a map click.</p>
              </div>
              <button
                type="submit"
                disabled={submitting}
                className="w-full rounded-lg bg-emerald-700 px-4 py-2.5 text-sm font-semibold text-white hover:bg-emerald-800 disabled:cursor-not-allowed disabled:opacity-60"
              >
                {submitting ? 'Submitting report…' : 'Submit report'}
              </button>
            </form>
          )}
        </section>
      </section>

      <section aria-labelledby="outage-list-title" className="space-y-4">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h2 id="outage-list-title" className="text-xl font-semibold text-slate-900">Recent outage reports</h2>
            <p className="mt-1 text-sm text-slate-600">Active reports and resolved reports from the last 30 days.</p>
          </div>
          {user?.role === 'ADMIN' && <span className="text-xs font-medium text-slate-500">Administrator controls enabled</span>}
        </div>

        {loading ? (
          <div role="status" className="rounded-xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-600">Loading community reports…</div>
        ) : reports.length === 0 ? (
          <div className="rounded-xl border border-dashed border-slate-300 bg-white p-10 text-center">
            <h3 className="font-semibold text-slate-800">No outage reports yet</h3>
            <p className="mt-1 text-sm text-slate-600">There are no active or recent issues in the community.</p>
          </div>
        ) : (
          <div className="grid gap-4 md:grid-cols-2">
            {reports.map((report) => {
              const canManage = user?.role === 'ADMIN' || myReportIds.has(report.id);
              const isEditing = editingId === report.id;
              return (
                <article key={report.id} className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap gap-2">
                      <span className={`rounded-full px-2.5 py-1 text-xs font-semibold ${report.status === 'ACTIVE' ? 'bg-rose-100 text-rose-800' : 'bg-slate-100 text-slate-700'}`}>
                        {report.status === 'ACTIVE' ? 'Active' : 'Resolved'}
                      </span>
                      <span className="rounded-full bg-amber-50 px-2.5 py-1 text-xs font-semibold text-amber-800">{labelFor(severities, report.severity)} severity</span>
                      {canManage && <span className="rounded-full bg-blue-50 px-2.5 py-1 text-xs font-semibold text-blue-800">{user?.role === 'ADMIN' ? 'Admin controls' : 'Your report'}</span>}
                    </div>
                    <span className="text-xs text-slate-500">{formatDate(report.startedAt)}</span>
                  </div>
                  <p className="mt-3 text-xs font-semibold uppercase tracking-wide text-slate-500">{labelFor(categories, report.category)}</p>
                  {isEditing ? (
                    <div className="mt-2 space-y-2">
                      <label className="sr-only" htmlFor={`edit-${report.id}`}>Edit report description</label>
                      <textarea
                        id={`edit-${report.id}`}
                        value={editDescription}
                        onChange={(event) => setEditDescription(event.target.value)}
                        maxLength={500}
                        minLength={8}
                        rows={3}
                        className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                      />
                      <div className="flex gap-2">
                        <button type="button" disabled={savingId === report.id} onClick={() => void updateReport(report.id, { description: editDescription })} className="rounded-md bg-emerald-700 px-3 py-2 text-xs font-semibold text-white disabled:opacity-60">Save</button>
                        <button type="button" onClick={() => setEditingId(null)} className="rounded-md border border-slate-300 px-3 py-2 text-xs font-semibold text-slate-700">Cancel</button>
                      </div>
                    </div>
                  ) : (
                    <p className="mt-2 whitespace-pre-wrap text-sm leading-6 text-slate-800">{report.description}</p>
                  )}
                  <p className="mt-3 text-sm text-slate-600">
                    {[report.street, report.ward].filter(Boolean).join(', ') || 'Location not specified'}
                  </p>
                  {report.resolvedAt && <p className="mt-1 text-xs text-slate-500">Resolved {formatDate(report.resolvedAt)}</p>}
                  {canManage && !isEditing && (
                    <div className="mt-4 flex flex-wrap gap-2 border-t border-slate-100 pt-3">
                      <button
                        type="button"
                        onClick={() => { setEditingId(report.id); setEditDescription(report.description); }}
                        className="rounded-md border border-slate-300 px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                      >
                        Edit report
                      </button>
                      <button
                        type="button"
                        disabled={savingId === report.id}
                        onClick={() => void updateReport(report.id, { status: report.status === 'ACTIVE' ? 'RESOLVED' : 'ACTIVE' })}
                        className="rounded-md bg-slate-900 px-3 py-2 text-xs font-semibold text-white hover:bg-slate-700 disabled:opacity-60"
                      >
                        {savingId === report.id ? 'Updating…' : report.status === 'ACTIVE' ? 'Mark resolved' : 'Reopen report'}
                      </button>
                    </div>
                  )}
                </article>
              );
            })}
          </div>
        )}

        <div className="flex items-center justify-between">
          <p className="text-sm text-slate-500">Page {page} of {totalPages}</p>
          <div className="flex gap-2">
            <button type="button" disabled={loading || page <= 1} onClick={() => setPage((current) => Math.max(1, current - 1))} className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-slate-700 disabled:opacity-50">Previous</button>
            <button type="button" disabled={loading || page >= totalPages} onClick={() => setPage((current) => current + 1)} className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-slate-700 disabled:opacity-50">Next</button>
          </div>
        </div>
      </section>

    </div>
  );
}
