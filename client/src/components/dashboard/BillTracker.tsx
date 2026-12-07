'use client';

import { ChangeEvent, useCallback, useEffect, useMemo, useState } from 'react';
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { api, errorMessage } from '@/lib/api';
import { Card } from '@/components/ui/Card';

type Bill = { id: string; billingMonth: string; unitsKwh: number; amountInr: number; createdAt: string };
type BillInput = { billingMonth: string; unitsKwh: number; amountInr: number };
type Extraction = BillInput & { confidence: number; needsReview: boolean; fileStored: boolean };
type SaveBillResult = { bill: Bill; pointsEarned: number };
type ApiBills = { bills: Bill[] };

const monthLabel = (month: string) => new Date(`${month}-15T12:00:00`).toLocaleDateString('en-IN', { month: 'short', year: '2-digit' });
const quantity = new Intl.NumberFormat('en-IN', { maximumFractionDigits: 1 });
const rupees = new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 0 });

export function BillTracker({ onSaved }: { onSaved?: () => void }) {
  const [bills, setBills] = useState<Bill[]>([]);
  const [loading, setLoading] = useState(true);
  const [file, setFile] = useState<File | null>(null);
  const [consent, setConsent] = useState(false);
  const [manualEntry, setManualEntry] = useState(false);
  const [review, setReview] = useState<Extraction | null>(null);
  const [values, setValues] = useState<BillInput>({ billingMonth: '', unitsKwh: 0, amountInr: 0 });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const loadBills = useCallback(async () => {
    setLoading(true);
    try {
      const data = await api<ApiBills>('/assistant/bills');
      setBills(data.bills);
    } catch (reason) {
      setError(errorMessage(reason, 'Could not load your saved bills.'));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { void loadBills(); }, [loadBills]);

  const chartData = useMemo(() => bills.map((bill) => ({
    ...bill,
    month: monthLabel(bill.billingMonth),
  })), [bills]);

  function chooseFile(event: ChangeEvent<HTMLInputElement>) {
    const nextFile = event.target.files?.[0] ?? null;
    setError('');
    setNotice('');
    setConsent(false);
    setReview(null);
    if (!nextFile) {
      setFile(null);
      return;
    }
    if (!['image/jpeg', 'image/png', 'image/webp', 'application/pdf'].includes(nextFile.type)) {
      setError('Choose a JPG, PNG, WebP image or PDF.');
      setFile(null);
      event.target.value = '';
      return;
    }
    if (nextFile.size > 8 * 1024 * 1024) {
      setError('Bill files must be 8 MB or smaller.');
      setFile(null);
      event.target.value = '';
      return;
    }
    setFile(nextFile);
    setManualEntry(false);
  }

  async function analyseBill() {
    if (!file || !consent) return;
    setBusy(true);
    setError('');
    setNotice('');
    try {
      const dataUrl = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onerror = () => reject(new Error('Could not read the selected bill file.'));
        reader.onload = () => typeof reader.result === 'string' ? resolve(reader.result) : reject(new Error('Could not read the selected bill file.'));
        reader.readAsDataURL(file);
      });
      const result = await api<Extraction>('/assistant/bills/analyse', {
        method: 'POST',
        json: { consent: true, mimeType: file.type, fileBase64: dataUrl.split(',')[1] },
      });
      setReview(result);
      setValues({ billingMonth: result.billingMonth, unitsKwh: result.unitsKwh, amountInr: result.amountInr });
    } catch (reason) {
      setError(errorMessage(reason, 'Could not analyse this bill. You can enter the figures manually.'));
    } finally {
      setBusy(false);
    }
  }

  function startManualEntry() {
    setReview(null);
    setFile(null);
    setConsent(false);
    setManualEntry(true);
    setError('');
    setNotice('');
    setValues({ billingMonth: new Date().toISOString().slice(0, 7), unitsKwh: 0, amountInr: 0 });
  }

  async function saveBill() {
    setBusy(true);
    setError('');
    setNotice('');
    try {
      const { bill, pointsEarned } = await api<SaveBillResult>('/assistant/bills', { method: 'POST', json: values });
      setBills((current) => [...current.filter((item) => item.id !== bill.id), bill].sort((a, b) => a.billingMonth.localeCompare(b.billingMonth)));
      setReview(null);
      setManualEntry(false);
      setFile(null);
      setConsent(false);
      setNotice(`Saved ${monthLabel(bill.billingMonth)} and earned ${pointsEarned} XP. The uploaded file was not retained.`);
      onSaved?.();
    } catch (reason) {
      setError(errorMessage(reason, 'Could not save this bill.'));
    } finally {
      setBusy(false);
    }
  }

  const canSave = /^\d{4}-(0[1-9]|1[0-2])$/.test(values.billingMonth)
    && Number.isFinite(values.unitsKwh) && values.unitsKwh >= 0
    && Number.isFinite(values.amountInr) && values.amountInr >= 0;

  return (
    <Card className="space-y-5 p-5 sm:p-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="text-xs font-bold uppercase tracking-[0.15em] text-slate-400">Bill insights</p>
          <h2 className="mt-1 text-lg font-black text-slate-950">Compare your monthly bills</h2>
          <p className="mt-1 max-w-2xl text-sm leading-5 text-slate-500">Save billed units and amount for each month to see changes over time. Bill totals are the amounts on your bill, not tariff estimates.</p>
        </div>
        <button type="button" onClick={startManualEntry} className="rounded-xl border border-emerald-200 px-3 py-2 text-sm font-bold text-emerald-800 hover:bg-emerald-50">Enter details manually</button>
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <div className="rounded-2xl border border-slate-100 bg-slate-50/70 p-4">
          <label htmlFor="urja-bill-file" className="text-sm font-bold text-slate-800">Analyse a bill photo or PDF</label>
          <input id="urja-bill-file" type="file" accept="image/jpeg,image/png,image/webp,application/pdf" onChange={chooseFile} className="mt-3 block w-full text-sm text-slate-600 file:mr-3 file:rounded-lg file:border-0 file:bg-white file:px-3 file:py-2 file:text-xs file:font-bold file:text-emerald-800" />
          {file && <p className="mt-2 truncate text-xs text-slate-500">{file.name} · {(file.size / 1024 / 1024).toFixed(1)} MB</p>}
          <label className="mt-3 flex items-start gap-2 text-xs leading-5 text-slate-600">
            <input type="checkbox" checked={consent} onChange={(event) => setConsent(event.target.checked)} className="mt-1 accent-emerald-700" />
            <span>I consent to sending this bill to Google Gemini for extraction. It can contain personal details; mask your name, address, and account number first. EnergiaHub does not retain the uploaded file.</span>
          </label>
          <button type="button" disabled={!file || !consent || busy} onClick={() => void analyseBill()} className="mt-3 rounded-xl bg-emerald-700 px-4 py-2.5 text-sm font-bold text-white hover:bg-emerald-800 disabled:cursor-not-allowed disabled:opacity-45">
            {busy && file ? 'Analysing…' : 'Analyse bill with Urja'}
          </button>
        </div>

        {(review || manualEntry) && (
          <div className="rounded-2xl border border-amber-100 bg-amber-50/60 p-4">
            <p className="text-sm font-bold text-slate-900">{review ? 'Review extracted details before saving' : 'Enter details from your bill'}</p>
            {review && <p className="mt-1 text-xs text-slate-600">AI confidence: {Math.round(review.confidence * 100)}%. Always confirm these figures against the original bill.</p>}
            <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-3">
              <label className="text-xs font-semibold text-slate-600">Billing month
                <input type="month" value={values.billingMonth} onChange={(event) => setValues((current) => ({ ...current, billingMonth: event.target.value }))} className="mt-1 block w-full rounded-lg border border-slate-200 bg-white px-2 py-2 text-sm text-slate-900" />
              </label>
              <label className="text-xs font-semibold text-slate-600">Units (kWh)
                <input type="number" min="0" step="0.1" value={values.unitsKwh} onChange={(event) => setValues((current) => ({ ...current, unitsKwh: Number(event.target.value) }))} className="mt-1 block w-full rounded-lg border border-slate-200 bg-white px-2 py-2 text-sm text-slate-900" />
              </label>
              <label className="text-xs font-semibold text-slate-600">Bill amount (₹)
                <input type="number" min="0" step="1" value={values.amountInr} onChange={(event) => setValues((current) => ({ ...current, amountInr: Number(event.target.value) }))} className="mt-1 block w-full rounded-lg border border-slate-200 bg-white px-2 py-2 text-sm text-slate-900" />
              </label>
            </div>
            <button type="button" disabled={!canSave || busy} onClick={() => void saveBill()} className="mt-3 rounded-xl bg-slate-950 px-4 py-2.5 text-sm font-bold text-white hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-45">{busy ? 'Saving…' : 'Confirm and save bill'}</button>
            <button type="button" onClick={() => { setReview(null); setManualEntry(false); }} className="ml-3 text-xs font-bold text-slate-600 hover:text-slate-900">Cancel</button>
          </div>
        )}
      </div>

      {error && <p role="alert" className="rounded-xl bg-red-50 px-3 py-2 text-sm text-red-800">{error}</p>}
      {notice && <p role="status" className="rounded-xl bg-emerald-50 px-3 py-2 text-sm text-emerald-800">{notice}</p>}

      {loading ? <p className="text-sm text-slate-500">Loading saved bills…</p> : bills.length ? (
        <div className="grid gap-4 xl:grid-cols-2">
          <div className="min-w-0 rounded-2xl border border-slate-100 p-4">
            <h3 className="text-sm font-bold text-slate-800">Billed energy (kWh)</h3>
            <div className="mt-3 h-56">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={chartData} margin={{ top: 8, right: 4, left: -20, bottom: 0 }}>
                  <CartesianGrid stroke="#e8eef0" vertical={false} />
                  <XAxis dataKey="month" tick={{ fontSize: 10, fill: '#64748b' }} axisLine={false} tickLine={false} />
                  <YAxis tick={{ fontSize: 10, fill: '#94a3b8' }} axisLine={false} tickLine={false} />
                  <Tooltip formatter={(value) => [`${quantity.format(Number(value))} kWh`, 'Billed energy']} />
                  <Bar dataKey="unitsKwh" fill="#059669" radius={[6, 6, 0, 0]} maxBarSize={38} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>
          <div className="min-w-0 rounded-2xl border border-slate-100 p-4">
            <h3 className="text-sm font-bold text-slate-800">Amount billed (₹)</h3>
            <div className="mt-3 h-56">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={chartData} margin={{ top: 8, right: 4, left: -10, bottom: 0 }}>
                  <CartesianGrid stroke="#e8eef0" vertical={false} />
                  <XAxis dataKey="month" tick={{ fontSize: 10, fill: '#64748b' }} axisLine={false} tickLine={false} />
                  <YAxis tick={{ fontSize: 10, fill: '#94a3b8' }} axisLine={false} tickLine={false} />
                  <Tooltip formatter={(value) => [rupees.format(Number(value)), 'Billed amount']} />
                  <Bar dataKey="amountInr" fill="#f59e0b" radius={[6, 6, 0, 0]} maxBarSize={38} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>
          <div className="xl:col-span-2 rounded-xl bg-slate-50 px-4 py-3 text-sm text-slate-600">
            {chartData.length > 1 ? (() => {
              const latest = chartData[chartData.length - 1];
              const previous = chartData[chartData.length - 2];
              const unitsDelta = latest.unitsKwh - previous.unitsKwh;
              const costDelta = latest.amountInr - previous.amountInr;
              return <p>Compared with {previous.month}, {latest.month} shows {unitsDelta >= 0 ? 'an increase' : 'a decrease'} of <strong className="text-slate-900">{quantity.format(Math.abs(unitsDelta))} kWh</strong> and {costDelta >= 0 ? 'an increase' : 'a decrease'} of <strong className="text-slate-900">{rupees.format(Math.abs(costDelta))}</strong>. This compares the two latest saved bills; billing periods and tariff changes may differ.</p>;
            })() : <p>Add another month to compare billed units and amount. Your confirmed bill entries appear here; use Ask Urja to discuss them.</p>}
          </div>
        </div>
      ) : <p className="rounded-xl bg-slate-50 px-4 py-5 text-center text-sm text-slate-500">No bills saved yet. Analyse a bill or enter the month, units, and amount manually.</p>}
    </Card>
  );
}
