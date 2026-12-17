'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { ArrowLeft, ArrowRight, ChefHat, Mail, ShieldCheck, Smartphone, Store } from 'lucide-react';
import { setVendorSession } from '@/lib/vendor-session';

type LoginMethod = 'email' | 'mobile';

export default function VendorLoginPage() {
  const router = useRouter();
  const [method, setMethod] = useState<LoginMethod>('email');
  const [contact, setContact] = useState('');
  const [code, setCode] = useState('');
  const [codeSent, setCodeSent] = useState(false);
  const [error, setError] = useState<string | null>(null);

  function handleContinue(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const value = contact.trim();
    const valid =
      method === 'email'
        ? /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value)
        : /^\+?[0-9\s()-]{8,18}$/.test(value);

    if (!valid) {
      setError(method === 'email' ? 'Enter a valid email address.' : 'Enter a valid mobile number.');
      return;
    }

    setError(null);
    setCodeSent(true);
  }

  function handleVerify(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (code !== '123456') {
      setError('That code didn’t match. Use the prototype code shown below.');
      return;
    }
    setVendorSession(contact.trim());
    router.replace('/vendor');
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
            Go live when you’re ready, receive food court orders in real time, and keep every ticket moving.
          </p>
          <div className="mt-10 flex items-center gap-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
            <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-emerald-50 text-emerald-700">
              <ShieldCheck className="h-6 w-6" />
            </div>
            <div>
              <p className="font-bold text-slate-900">One simple order board</p>
              <p className="mt-1 text-sm text-slate-500">Accept, prepare, and hand off from one place.</p>
            </div>
          </div>
        </section>

        <section className="mx-auto w-full max-w-md rounded-3xl border border-slate-200 bg-white p-7 shadow-xl shadow-slate-200/60 sm:p-9">
          <div className="mb-7 flex h-12 w-12 items-center justify-center rounded-2xl bg-orange-50 text-orange-700">
            {method === 'email' ? <Mail className="h-6 w-6" /> : <Smartphone className="h-6 w-6" />}
          </div>
          <p className="text-sm font-bold text-orange-700">VENDOR PORTAL</p>
          <h2 className="mt-2 text-3xl font-black tracking-tight text-slate-950">
            {codeSent ? 'Verify your contact' : 'Welcome back'}
          </h2>
          <p className="mt-2 text-sm leading-6 text-slate-500">
            {codeSent
              ? `Confirm your contact: ${contact.trim()}.`
              : 'Sign in to manage your outlet and incoming orders.'}
          </p>

          {!codeSent ? (
            <form onSubmit={handleContinue} className="mt-7">
              <div className="grid grid-cols-2 rounded-xl bg-slate-100 p-1">
                <button
                  type="button"
                  onClick={() => {
                    setMethod('email');
                    setError(null);
                  }}
                  className={`rounded-lg py-2.5 text-sm font-bold transition ${method === 'email' ? 'bg-white text-slate-950 shadow-sm' : 'text-slate-500'}`}
                >
                  Email
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setMethod('mobile');
                    setError(null);
                  }}
                  className={`rounded-lg py-2.5 text-sm font-bold transition ${method === 'mobile' ? 'bg-white text-slate-950 shadow-sm' : 'text-slate-500'}`}
                >
                  Mobile
                </button>
              </div>
              <label htmlFor="vendor-contact" className="mb-2 mt-5 block text-sm font-semibold text-slate-700">
                {method === 'email' ? 'Work email' : 'Mobile number'}
              </label>
              <input
                id="vendor-contact"
                autoComplete={method === 'email' ? 'email' : 'tel'}
                inputMode={method === 'email' ? 'email' : 'tel'}
                type={method === 'email' ? 'email' : 'tel'}
                value={contact}
                onChange={(event) => setContact(event.target.value)}
                placeholder={method === 'email' ? 'you@restaurant.com' : '+91 98765 43210'}
                className="w-full rounded-xl border border-slate-300 px-4 py-3.5 text-sm text-slate-950 outline-none transition placeholder:text-slate-400 focus:border-orange-500 focus:ring-4 focus:ring-orange-100"
                required
              />
              <button
                type="submit"
                className="mt-5 inline-flex w-full items-center justify-center gap-2 rounded-xl bg-orange-600 px-4 py-3.5 text-sm font-bold text-white shadow-lg shadow-orange-600/20 transition hover:bg-orange-700"
              >
                Continue <ArrowRight className="h-4 w-4" />
              </button>
            </form>
          ) : (
            <form onSubmit={handleVerify} className="mt-7">
              <label htmlFor="verification-code" className="mb-2 block text-sm font-semibold text-slate-700">
                6-digit verification code
              </label>
              <input
                id="verification-code"
                autoComplete="one-time-code"
                inputMode="numeric"
                pattern="[0-9]{6}"
                maxLength={6}
                value={code}
                onChange={(event) => setCode(event.target.value.replace(/\D/g, ''))}
                placeholder="000000"
                className="w-full rounded-xl border border-slate-300 px-4 py-3.5 text-center font-mono text-xl tracking-[0.4em] text-slate-950 outline-none focus:border-orange-500 focus:ring-4 focus:ring-orange-100"
                required
              />
              <p className="mt-3 rounded-lg bg-amber-50 px-3 py-2 text-xs leading-5 text-amber-800">
                Prototype sign-in only — use <strong>123456</strong>. No code is sent and this is not production authentication.
              </p>
              <button
                type="submit"
                className="mt-5 inline-flex w-full items-center justify-center gap-2 rounded-xl bg-orange-600 px-4 py-3.5 text-sm font-bold text-white shadow-lg shadow-orange-600/20 transition hover:bg-orange-700"
              >
                Verify and open dashboard <ArrowRight className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={() => {
                  setCodeSent(false);
                  setCode('');
                  setError(null);
                }}
                className="mt-3 inline-flex w-full items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-sm font-semibold text-slate-600 hover:bg-slate-50"
              >
                <ArrowLeft className="h-4 w-4" /> Change contact
              </button>
            </form>
          )}

          {error && (
            <p role="alert" className="mt-4 rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-700">
              {error}
            </p>
          )}
          <p className="mt-7 border-t border-slate-100 pt-5 text-center text-xs leading-5 text-slate-400">
            By continuing, you agree to ShopHop’s vendor terms and privacy policy.
          </p>
        </section>
      </div>
    </main>
  );
}
