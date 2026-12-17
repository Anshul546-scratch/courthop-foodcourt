'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { ArrowRight, ChefHat, Store } from 'lucide-react';
import { apiClient } from '@/lib/client';
import { clearAdminSession, setVendorSession } from '@/lib/vendor-session';

export default function VendorLoginPage() {
  const router = useRouter();
  const [loginId, setLoginId] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    setBusy(true);
    try {
      const { token } = await apiClient.loginVendor(loginId, password);
      clearAdminSession();
      setVendorSession(token);
      router.replace('/vendor');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to sign in');
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="min-h-screen bg-[#f7f8fa]">
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex max-w-7xl items-center justify-between px-5 py-4">
          <Link href="/" className="flex items-center gap-2.5">
            <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-orange-600 text-white">
              <Store className="h-5 w-5" />
            </span>
            <span className="text-lg font-extrabold tracking-tight text-slate-950">ShopHop</span>
          </Link>
          <Link href="/" className="text-sm font-semibold text-slate-600 hover:text-slate-950">
            Customer storefront
          </Link>
        </div>
      </header>

      <div className="mx-auto grid min-h-[calc(100vh-73px)] max-w-7xl items-center gap-12 px-5 py-12 lg:grid-cols-2">
        <section className="hidden lg:block">
          <div className="inline-flex items-center gap-2 rounded-full bg-orange-100 px-3 py-1.5 text-xs font-bold uppercase tracking-wider text-orange-800">
            <ChefHat className="h-4 w-4" />
            ShopHop for vendors
          </div>
          <h1 className="mt-6 max-w-xl text-5xl font-black leading-[1.08] tracking-tight text-slate-950">
            Your kitchen,
            <br />
            <span className="text-orange-600">in sync.</span>
          </h1>
          <p className="mt-5 max-w-lg text-lg leading-8 text-slate-600">
            Manage your outlet, menu and live food court orders from one place.
          </p>
        </section>

        <section className="mx-auto w-full max-w-md rounded-3xl border border-slate-200 bg-white p-7 shadow-xl shadow-slate-200/60 sm:p-9">
          <div className="mb-7 flex h-12 w-12 items-center justify-center rounded-2xl bg-orange-50 text-orange-700">
            <ChefHat className="h-6 w-6" />
          </div>
          <p className="text-sm font-bold text-orange-700">VENDOR PORTAL</p>
          <h2 className="mt-2 text-3xl font-black tracking-tight text-slate-950">Welcome back</h2>
          <p className="mt-2 text-sm leading-6 text-slate-500">
            Sign in with your outlet’s approved login ID and password.
          </p>

          <form onSubmit={handleSubmit} className="mt-7 space-y-4">
            <div>
              <label htmlFor="login-id" className="mb-2 block text-sm font-semibold text-slate-700">
                Outlet login ID
              </label>
              <input
                id="login-id"
                autoComplete="username"
                value={loginId}
                onChange={(event) => setLoginId(event.target.value)}
                placeholder="your-outlet-id"
                className="w-full rounded-xl border border-slate-300 px-4 py-3.5 text-sm text-slate-950 outline-none focus:border-orange-500 focus:ring-4 focus:ring-orange-100"
                required
              />
            </div>
            <div>
              <label htmlFor="password" className="mb-2 block text-sm font-semibold text-slate-700">
                Password
              </label>
              <input
                id="password"
                type="password"
                autoComplete="current-password"
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                className="w-full rounded-xl border border-slate-300 px-4 py-3.5 text-sm text-slate-950 outline-none focus:border-orange-500 focus:ring-4 focus:ring-orange-100"
                required
              />
            </div>
            {error && <p role="alert" className="rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-700">{error}</p>}
            <button
              disabled={busy}
              type="submit"
              className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-orange-600 px-4 py-3.5 text-sm font-bold text-white transition hover:bg-orange-700 disabled:opacity-60"
            >
              {busy ? 'Signing in…' : 'Sign in'} <ArrowRight className="h-4 w-4" />
            </button>
          </form>

          <p className="mt-6 border-t border-slate-100 pt-5 text-center text-sm text-slate-500">
            New to ShopHop?{' '}
            <Link href="/vendor/apply" className="font-bold text-orange-700 hover:text-orange-800">
              Apply to list your outlet
            </Link>
          </p>
          <p className="mt-4 text-center text-xs text-slate-400">
            <Link href="/admin/login" className="hover:text-slate-700">ShopHop admin</Link>
          </p>
        </section>
      </div>
    </main>
  );
}
