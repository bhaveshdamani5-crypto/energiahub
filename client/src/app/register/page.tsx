'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { FormEvent, useState } from 'react';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { Input } from '@/components/ui/Input';
import { useAuth } from '@/lib/auth';
import { errorMessage } from '@/lib/api';
import { useToast } from '@/components/ui/Toast';

export default function RegisterPage() {
  const { register } = useAuth();
  const router = useRouter();
  const toast = useToast();
  const [form, setForm] = useState({ name: '', email: '', password: '', ward: '', householdSize: '3' });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [serverError, setServerError] = useState('');
  const [busy, setBusy] = useState(false);

  const set = (k: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement>) => setForm((f) => ({ ...f, [k]: e.target.value }));

  function validate() {
    const e: Record<string, string> = {};
    if (form.name.trim().length < 2) e.name = 'Name must be at least 2 characters';
    if (!/^\S+@\S+\.\S+$/.test(form.email)) e.email = 'Enter a valid email';
    if (form.password.length < 8) e.password = 'Password must be at least 8 characters';
    const hs = Number(form.householdSize);
    if (!Number.isInteger(hs) || hs < 1 || hs > 20) e.householdSize = 'Enter a number between 1 and 20';
    setErrors(e);
    return Object.keys(e).length === 0;
  }

  async function onSubmit(ev: FormEvent) {
    ev.preventDefault();
    setServerError('');
    if (!validate()) return;
    setBusy(true);
    try {
      await register({
        name: form.name.trim(),
        email: form.email.trim(),
        password: form.password,
        ward: form.ward.trim() || undefined,
        householdSize: Number(form.householdSize),
      });
      toast('Account created. Welcome to EnergiaHub!', 'success');
      router.push('/dashboard');
    } catch (err) {
      setServerError(errorMessage(err, 'Could not create account'));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="mx-auto max-w-md">
      <Card>
        <h1 className="text-2xl font-bold">Create your account</h1>
        <form onSubmit={onSubmit} className="mt-5 space-y-4" noValidate>
          <Input label="Full name" autoComplete="name" value={form.name} onChange={set('name')} error={errors.name} />
          <Input label="Email" type="email" autoComplete="email" value={form.email} onChange={set('email')} error={errors.email} />
          <Input label="Password" type="password" autoComplete="new-password" value={form.password} onChange={set('password')} error={errors.password} hint="At least 8 characters" />
          <div className="grid grid-cols-2 gap-3">
            <Input label="Ward / locality" value={form.ward} onChange={set('ward')} hint="e.g. Ward 12" />
            <Input label="Household size" type="number" min={1} max={20} value={form.householdSize} onChange={set('householdSize')} error={errors.householdSize} />
          </div>
          {serverError && (
            <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">
              {serverError}
            </p>
          )}
          <Button type="submit" loading={busy} className="w-full">
            Sign up
          </Button>
        </form>
        <p className="mt-4 text-center text-sm text-slate-600">
          Already registered?{' '}
          <Link href="/login" className="font-semibold text-emerald-700 hover:underline">
            Log in
          </Link>
        </p>
      </Card>
    </div>
  );
}
