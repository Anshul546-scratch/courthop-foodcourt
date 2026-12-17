'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { ArrowRight, ShieldCheck } from 'lucide-react';
import { apiClient } from '@/lib/client';
import { clearVendorSession, setAdminSession } from '@/lib/vendor-session';

export default function AdminLoginPage() {
  const router = useRouter();
  const [loginId, setLoginId] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    setBusy(true);
    try {
      const { token } = await apiClient.loginAdmin(loginId, password);
      clearVendorSession();
      setAdminSession(token);
      router.replace('/admin/approvals');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to sign in');
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="flex min-h-screen items-center justify-center bg-slate-100 px-4 py-10">
      <section className="w-full max-w-md rounded-3xl border border-slate-200 bg-white p-8 shadow-xl">
        <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-indigo-50 text-indigo-700"><ShieldCheck className="h-6 w-6" /></div>
        <p className="mt-6 text-xs font-bold uppercase tracking-[0.16em] text-indigo-700">ShopHop administration</p>
        <h1 className="mt-2 text-3xl font-black text-slate-950">Admin sign in</h1>
        <p className="mt-2 text-sm leading-6 text-slate-500">Review vendor applications and approve new outlets.</p>
        <form onSubmit={submit} className="mt-7 space-y-4">
          <label className="block text-sm font-semibold text-slate-700">Admin login ID
            <input autoComplete="username" value={loginId} onChange={(e) => setLoginId(e.target.value)} required className="mt-1.5 w-full rounded-xl border border-slate-300 px-4 py-3 text-sm outline-none focus:border-indigo-500 focus:ring-4 focus:ring-indigo-100" />
          </label>
          <label className="block text-sm font-semibold text-slate-700">Password
            <input type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} required className="mt-1.5 w-full rounded-xl border border-slate-300 px-4 py-3 text-sm outline-none focus:border-indigo-500 focus:ring-4 focus:ring-indigo-100" />
          </label>
          {error && <p role="alert" className="rounded-xl bg-rose-50 px-3 py-2.5 text-sm text-rose-700">{error}</p>}
          <button type="submit" disabled={busy} className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-indigo-700 px-4 py-3.5 text-sm font-bold text-white hover:bg-indigo-800 disabled:opacity-60">
            {busy ? 'Signing in…' : 'Sign in'} <ArrowRight className="h-4 w-4" />
          </button>
        </form>
        <p className="mt-5 text-xs leading-5 text-slate-400">Admin credentials must be configured as SHOPHOP_ADMIN_LOGIN_ID and SHOPHOP_ADMIN_PASSWORD on the API service.</p>
        <Link href="/vendor/login" className="mt-5 block text-center text-sm font-semibold text-slate-600 hover:text-slate-950">Back to vendor sign in</Link>
      </section>
    </main>
  );
}
