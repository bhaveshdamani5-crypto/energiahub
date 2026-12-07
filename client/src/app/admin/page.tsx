'use client';

import { FormEvent, useCallback, useEffect, useState } from 'react';
import { api, errorMessage } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { Card } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';
import { Select } from '@/components/ui/Select';

type Overview = {
  totals: Record<string, number>;
  usersByWard: Array<{ ward: string; users: number }>;
  recentUsers: Array<{ id: string; name: string; email: string; city: string; ward: string | null; createdAt: string }>;
};
type UserRow = { id: string; name: string; email: string; role: 'USER' | 'ADMIN'; city: string; ward: string | null; points: number; createdAt: string };
type QuizRow = { id: string; slug: string; title: string; locale: string; category: string; active: boolean; createdAt: string };
type InstallerRow = { id: string; name: string; city: string; active: boolean; verified: boolean; createdAt: string };

export default function AdminPage() {
  const { user, loading: authLoading } = useAuth();
  const [overview, setOverview] = useState<Overview | null>(null);
  const [users, setUsers] = useState<UserRow[]>([]);
  const [quizzes, setQuizzes] = useState<QuizRow[]>([]);
  const [installers, setInstallers] = useState<InstallerRow[]>([]);
  const [search, setSearch] = useState('');
  const [appliedSearch, setAppliedSearch] = useState('');
  const [page, setPage] = useState(1);
  const [totalUsers, setTotalUsers] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState('');
  const [quizForm, setQuizForm] = useState({ slug: '', title: '', description: '', locale: 'en', category: 'Energy literacy', prompt: '', options: '', answerIndex: '0', explanation: '' });
  const [installerForm, setInstallerForm] = useState({ name: '', description: '', city: 'Bengaluru', wards: '', services: '', priceRange: '' });

  const loadAdminData = useCallback(async () => {
    if (!user || user.role !== 'ADMIN') return;
    setLoading(true);
    setError('');
    try {
      const query = new URLSearchParams({ page: String(page), pageSize: '20' });
      if (appliedSearch) query.set('q', appliedSearch);
      const [overviewData, userData, quizData, installerData] = await Promise.all([
        api<Overview>('/admin/overview'),
        api<{ users: UserRow[]; total: number }>(`/admin/users?${query}`),
        api<{ quizzes: QuizRow[] }>('/admin/quizzes'),
        api<{ installers: InstallerRow[] }>('/admin/installers'),
      ]);
      setOverview(overviewData);
      setUsers(userData.users);
      setTotalUsers(userData.total);
      setQuizzes(quizData.quizzes);
      setInstallers(installerData.installers);
    } catch (reason) {
      setError(errorMessage(reason, 'Could not load the admin workspace.'));
    } finally {
      setLoading(false);
    }
  }, [appliedSearch, page, user]);

  useEffect(() => {
    if (!authLoading) void loadAdminData();
  }, [authLoading, loadAdminData]);

  async function updateUser(row: UserRow, role: string, ward: string) {
    setBusy(row.id);
    setError('');
    setMessage('');
    try {
      await api(`/admin/users/${row.id}`, { method: 'PATCH', json: { role, ward: ward.trim() || null } });
      setMessage(`Updated ${row.name}.`);
      await loadAdminData();
    } catch (reason) {
      setError(errorMessage(reason, 'Could not update user.'));
    } finally {
      setBusy('');
    }
  }

  async function createQuiz(event: FormEvent) {
    event.preventDefault();
    setError('');
    setMessage('');
    const options = quizForm.options.split('\n').map((option) => option.trim()).filter(Boolean);
    const answerIndex = Number(quizForm.answerIndex);
    if (options.length < 2 || options.length > 10) return setError('Add 2–10 answer options, one per line.');
    if (!Number.isInteger(answerIndex) || answerIndex < 0 || answerIndex >= options.length) return setError('Correct option number must match a listed option, starting at 0.');
    setBusy('quiz');
    try {
      await api('/admin/quizzes', {
        method: 'POST',
        json: {
          slug: quizForm.slug,
          title: quizForm.title,
          description: quizForm.description,
          locale: quizForm.locale,
          category: quizForm.category,
          questions: [{ prompt: quizForm.prompt, options, answerIndex, explanation: quizForm.explanation }],
        },
      });
      setQuizForm({ slug: '', title: '', description: '', locale: 'en', category: 'Energy literacy', prompt: '', options: '', answerIndex: '0', explanation: '' });
      setMessage('Quiz content published.');
      await loadAdminData();
    } catch (reason) {
      setError(errorMessage(reason, 'Could not publish quiz.'));
    } finally {
      setBusy('');
    }
  }

  async function createInstaller(event: FormEvent) {
    event.preventDefault();
    setError('');
    setMessage('');
    const wards = installerForm.wards.split(',').map((value) => value.trim()).filter(Boolean);
    const services = installerForm.services.split(',').map((value) => value.trim()).filter(Boolean);
    setBusy('installer');
    try {
      await api('/admin/installers', {
        method: 'POST',
        json: {
          name: installerForm.name,
          description: installerForm.description,
          city: installerForm.city,
          wards,
          services,
          priceRange: installerForm.priceRange || undefined,
        },
      });
      setInstallerForm({ name: '', description: '', city: 'Bengaluru', wards: '', services: '', priceRange: '' });
      setMessage('Installer listing published.');
      await loadAdminData();
    } catch (reason) {
      setError(errorMessage(reason, 'Could not publish installer listing.'));
    } finally {
      setBusy('');
    }
  }

  async function toggleQuiz(item: QuizRow) {
    setBusy(item.id);
    try {
      await api(`/admin/quizzes/${item.id}`, { method: 'PATCH', json: { active: !item.active } });
      await loadAdminData();
    } catch (reason) {
      setError(errorMessage(reason, 'Could not update quiz.'));
    } finally {
      setBusy('');
    }
  }

  async function toggleInstaller(item: InstallerRow, field: 'active' | 'verified') {
    setBusy(item.id);
    try {
      await api(`/admin/installers/${item.id}`, { method: 'PATCH', json: { [field]: !item[field] } });
      await loadAdminData();
    } catch (reason) {
      setError(errorMessage(reason, 'Could not update installer listing.'));
    } finally {
      setBusy('');
    }
  }

  async function exportReport() {
    if (!overview) return;
    setBusy('pdf');
    try {
      const { jsPDF } = await import('jspdf');
      const document = new jsPDF();
      document.setFontSize(18);
      document.text('EnergiaHub — Admin summary', 16, 20);
      document.setFontSize(10);
      document.text(`Generated ${new Date().toLocaleString('en-IN')}`, 16, 28);
      let y = 42;
      document.setFontSize(12);
      for (const [label, value] of Object.entries(overview.totals)) {
        document.text(`${label.replace(/[A-Z]/g, (letter) => ` ${letter.toLowerCase()}`)}: ${value}`, 16, y);
        y += 8;
      }
      y += 8;
      document.setFontSize(14);
      document.text('Users by ward', 16, y);
      y += 9;
      document.setFontSize(11);
      for (const row of overview.usersByWard) {
        if (y > 275) { document.addPage(); y = 20; }
        document.text(`${row.ward}: ${row.users}`, 16, y);
        y += 7;
      }
      document.save(`energiahub-admin-${new Date().toISOString().slice(0, 10)}.pdf`);
    } catch (reason) {
      setError(errorMessage(reason, 'Could not export the admin report.'));
    } finally {
      setBusy('');
    }
  }

  if (authLoading) return <div className="p-8 text-slate-600">Checking administrator access…</div>;
  if (!user || user.role !== 'ADMIN') return <Card><h1 className="text-xl font-bold">Administrator access required</h1><p className="mt-2 text-sm text-slate-600">Log in using an administrator account to open this workspace.</p></Card>;

  return (
    <div className="space-y-6">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div><p className="text-sm font-bold uppercase tracking-widest text-emerald-700">Admin & analytics</p><h1 className="mt-2 text-3xl font-black">EnergiaHub operations</h1><p className="mt-1 text-slate-600">Monitor engagement and manage users, learning content and marketplace listings.</p></div>
        <Button onClick={() => void exportReport()} loading={busy === 'pdf'}>Download PDF report</Button>
      </header>

      {error && <Card><p role="alert" className="text-sm text-red-700">{error}</p></Card>}
      {message && <p role="status" className="rounded-xl bg-emerald-50 p-3 text-sm text-emerald-800">{message}</p>}
      {loading && !overview ? <div className="grid gap-3 sm:grid-cols-3"><div className="h-24 animate-pulse rounded-2xl bg-slate-200" /><div className="h-24 animate-pulse rounded-2xl bg-slate-200" /><div className="h-24 animate-pulse rounded-2xl bg-slate-200" /></div> : overview && (
        <>
          <section className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5" aria-label="Platform totals">
            {Object.entries(overview.totals).map(([label, value]) => <Card key={label}><p className="text-xs font-semibold uppercase text-slate-500">{label.replace(/[A-Z]/g, (letter) => ` ${letter.toLowerCase()}`)}</p><p className="mt-2 text-2xl font-extrabold">{value.toLocaleString('en-IN')}</p></Card>)}
          </section>

          <section className="grid gap-4 lg:grid-cols-2">
            <Card>
              <h2 className="font-bold">Users by ward</h2>
              {!overview.usersByWard.length ? <p className="mt-2 text-sm text-slate-600">No ward data recorded.</p> : <ul className="mt-3 space-y-3">{overview.usersByWard.map((row) => {
                const max = Math.max(1, ...overview.usersByWard.map((item) => item.users));
                return <li key={row.ward}><div className="flex justify-between text-sm"><span>{row.ward}</span><span>{row.users}</span></div><div className="mt-1 h-2 rounded-full bg-slate-100"><div className="h-2 rounded-full bg-emerald-600" style={{ width: `${row.users / max * 100}%` }} /></div></li>;
              })}</ul>}
            </Card>
            <Card>
              <h2 className="font-bold">Recent registrations</h2>
              {!overview.recentUsers.length ? <p className="mt-2 text-sm text-slate-600">No user registrations yet.</p> : <ul className="mt-3 divide-y divide-slate-100">{overview.recentUsers.map((row) => <li key={row.id} className="flex justify-between gap-3 py-2 text-sm"><span>{row.name} <span className="text-slate-500">{row.email}</span></span><span className="text-slate-500">{row.ward || row.city}</span></li>)}</ul>}
            </Card>
          </section>

          <Card>
            <h2 className="font-bold">User management</h2>
            <form onSubmit={(event) => { event.preventDefault(); setPage(1); setAppliedSearch(search.trim()); }} className="my-3 flex flex-wrap items-end gap-2">
              <Input label="Search users by name, email or ward" value={search} onChange={(event) => setSearch(event.target.value)} />
              <Button type="submit">Search</Button>
              <Button type="button" variant="secondary" onClick={() => { setSearch(''); setAppliedSearch(''); setPage(1); }}>Clear</Button>
            </form>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[700px] text-left text-sm">
                <thead className="border-b bg-slate-50 text-xs uppercase text-slate-500"><tr><th className="p-2">User</th><th className="p-2">Role</th><th className="p-2">Ward</th><th className="p-2">Points</th><th className="p-2">Action</th></tr></thead>
                <tbody className="divide-y divide-slate-100">{users.map((row) => (
                  <UserManagementRow key={row.id} user={row} busy={busy === row.id} onSave={updateUser} />
                ))}</tbody>
              </table>
            </div>
            <div className="mt-3 flex items-center justify-between text-sm"><span>{totalUsers} users · page {page}</span><div className="flex gap-2"><Button variant="secondary" disabled={page <= 1} onClick={() => setPage((value) => value - 1)}>Previous</Button><Button variant="secondary" disabled={page * 20 >= totalUsers} onClick={() => setPage((value) => value + 1)}>Next</Button></div></div>
          </Card>

          <section className="grid gap-4 lg:grid-cols-2">
            <Card>
              <h2 className="font-bold">Learning content</h2>
              <ul className="mt-3 space-y-2">{quizzes.map((item) => <li key={item.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-100 p-2 text-sm"><span>{item.title} · {item.locale} · {item.category}</span><Button variant="secondary" loading={busy === item.id} onClick={() => void toggleQuiz(item)}>{item.active ? 'Disable' : 'Enable'}</Button></li>)}</ul>
              <form onSubmit={(event) => void createQuiz(event)} className="mt-4 space-y-3 border-t border-slate-100 pt-4">
                <h3 className="font-semibold">Add quiz question</h3>
                <div className="grid gap-3 sm:grid-cols-2">
                  <Input label="Unique slug" value={quizForm.slug} onChange={(event) => setQuizForm({ ...quizForm, slug: event.target.value })} placeholder="solar-safety-hi" />
                  <Input label="Quiz title" value={quizForm.title} onChange={(event) => setQuizForm({ ...quizForm, title: event.target.value })} />
                  <Input label="Description" value={quizForm.description} onChange={(event) => setQuizForm({ ...quizForm, description: event.target.value })} />
                  <Select label="Language" value={quizForm.locale} onChange={(event) => setQuizForm({ ...quizForm, locale: event.target.value })} options={[{ value: 'en', label: 'English' }, { value: 'hi', label: 'Hindi' }, { value: 'kn', label: 'Kannada' }]} />
                  <Input label="Category" value={quizForm.category} onChange={(event) => setQuizForm({ ...quizForm, category: event.target.value })} />
                  <Input label="Question" value={quizForm.prompt} onChange={(event) => setQuizForm({ ...quizForm, prompt: event.target.value })} />
                  <label className="text-sm font-medium text-slate-700">Options (one per line)<textarea value={quizForm.options} onChange={(event) => setQuizForm({ ...quizForm, options: event.target.value })} rows={4} className="mt-1 w-full rounded-xl border border-slate-300 p-2" /></label>
                  <div className="space-y-3"><Input label="Correct option index (starts at 0)" type="number" min="0" value={quizForm.answerIndex} onChange={(event) => setQuizForm({ ...quizForm, answerIndex: event.target.value })} /><Input label="Explanation" value={quizForm.explanation} onChange={(event) => setQuizForm({ ...quizForm, explanation: event.target.value })} /></div>
                </div>
                <Button type="submit" loading={busy === 'quiz'}>Publish quiz</Button>
              </form>
            </Card>

            <Card>
              <h2 className="font-bold">Marketplace listings</h2>
              <ul className="mt-3 space-y-2">{installers.map((item) => <li key={item.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-100 p-2 text-sm"><span>{item.name} · {item.city} {item.verified ? '· Verified' : ''}</span><div className="flex gap-2"><Button variant="secondary" loading={busy === item.id} onClick={() => void toggleInstaller(item, 'verified')}>{item.verified ? 'Unverify' : 'Verify'}</Button><Button variant="secondary" loading={busy === item.id} onClick={() => void toggleInstaller(item, 'active')}>{item.active ? 'Disable' : 'Enable'}</Button></div></li>)}</ul>
              <form onSubmit={(event) => void createInstaller(event)} className="mt-4 space-y-3 border-t border-slate-100 pt-4">
                <h3 className="font-semibold">Add installer</h3>
                <Input label="Installer name" value={installerForm.name} onChange={(event) => setInstallerForm({ ...installerForm, name: event.target.value })} />
                <label className="block text-sm font-medium text-slate-700">Description<textarea value={installerForm.description} onChange={(event) => setInstallerForm({ ...installerForm, description: event.target.value })} rows={3} className="mt-1 w-full rounded-xl border border-slate-300 p-2" /></label>
                <div className="grid gap-3 sm:grid-cols-2">
                  <Input label="City" value={installerForm.city} onChange={(event) => setInstallerForm({ ...installerForm, city: event.target.value })} />
                  <Input label="Price range (optional)" value={installerForm.priceRange} onChange={(event) => setInstallerForm({ ...installerForm, priceRange: event.target.value })} />
                  <Input label="Wards (comma separated)" value={installerForm.wards} onChange={(event) => setInstallerForm({ ...installerForm, wards: event.target.value })} />
                  <Input label="Services (comma separated)" value={installerForm.services} onChange={(event) => setInstallerForm({ ...installerForm, services: event.target.value })} />
                </div>
                <Button type="submit" loading={busy === 'installer'}>Publish installer</Button>
              </form>
            </Card>
          </section>
        </>
      )}
    </div>
  );
}

function UserManagementRow({ user, busy, onSave }: {
  user: UserRow;
  busy: boolean;
  onSave: (user: UserRow, role: string, ward: string) => Promise<void>;
}) {
  const [role, setRole] = useState(user.role);
  const [ward, setWard] = useState(user.ward ?? '');
  useEffect(() => { setRole(user.role); setWard(user.ward ?? ''); }, [user.role, user.ward]);
  return (
    <tr>
      <td className="p-2"><p className="font-semibold">{user.name}</p><p className="text-xs text-slate-500">{user.email}</p></td>
      <td className="p-2"><Select label={`Role for ${user.name}`} value={role} onChange={(event) => setRole(event.target.value as 'USER' | 'ADMIN')} options={[{ value: 'USER', label: 'User' }, { value: 'ADMIN', label: 'Admin' }]} /></td>
      <td className="p-2"><Input label={`Ward for ${user.name}`} value={ward} onChange={(event) => setWard(event.target.value)} /></td>
      <td className="p-2">{user.points}</td>
      <td className="p-2"><Button variant="secondary" loading={busy} onClick={() => void onSave(user, role, ward)}>Update</Button></td>
    </tr>
  );
}
