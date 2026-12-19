'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { ArrowLeft, ArrowRight } from 'lucide-react';
import { apiClient } from '@/lib/client';
import { setCustomerSession } from '@/lib/vendor-session';

export default function CustomerLoginPage() {
  const router = useRouter();
  const [type, setType] = useState<'email' | 'mobile'>('mobile');
  const [contact, setContact] = useState('');
  const [code, setCode] = useState('');
  const [sent, setSent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function sendCode(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const response = await apiClient.requestCustomerOtp(type, contact.trim());
      setSent(true);
      if (response.testCode) setCode(response.testCode);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to send verification code');
    } finally {
      setBusy(false);
    }
  }

  async function verifyCode(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const { token } = await apiClient.verifyCustomerOtp(type, contact.trim(), code.trim());
      setCustomerSession(token);
      router.replace('/order');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to verify code');
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="grid min-h-screen place-items-center bg-slate-50 px-4 py-10">
      <section className="w-full max-w-md rounded-3xl border border-slate-200 bg-white p-7 shadow-xl shadow-slate-200/60 sm:p-9">
        <Link href="/" className="inline-flex items-center gap-1.5 text-sm font-semibold text-slate-500 hover:text-slate-900"><ArrowLeft className="h-4 w-4" /> ShopHop</Link>
        <p className="mt-8 text-sm font-bold text-orange-700">CUSTOMER ACCOUNT</p>
        <h1 className="mt-2 text-3xl font-black tracking-tight text-slate-950">{sent ? 'Verify it’s you' : 'Welcome to ShopHop'}</h1>
        <p className="mt-2 text-sm leading-6 text-slate-500">{sent ? `Enter the verification code sent to ${contact}.` : 'Sign in with your email or mobile number to place orders and follow updates.'}</p>
        <form onSubmit={sent ? verifyCode : sendCode} className="mt-7 space-y-4">
          {!sent && <div className="grid grid-cols-2 rounded-xl bg-slate-100 p-1">
            <button type="button" onClick={() => setType('mobile')} className={`rounded-lg py-2.5 text-sm font-bold ${type === 'mobile' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-500'}`}>Mobile</button>
            <button type="button" onClick={() => setType('email')} className={`rounded-lg py-2.5 text-sm font-bold ${type === 'email' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-500'}`}>Email</button>
          </div>}
          {!sent ? <label className="block text-sm font-semibold text-slate-700">{type === 'mobile' ? 'Mobile number' : 'Email address'}<input autoComplete={type === 'mobile' ? 'tel' : 'email'} type={type === 'email' ? 'email' : 'tel'} value={contact} onChange={(event) => setContact(event.target.value)} required className="mt-1.5 w-full rounded-xl border border-slate-300 px-4 py-3.5 text-sm outline-none focus:border-orange-500 focus:ring-4 focus:ring-orange-100" placeholder={type === 'mobile' ? '+91 98765 43210' : 'you@example.com'} /></label>
            : <label className="block text-sm font-semibold text-slate-700">Verification code<input autoComplete="one-time-code" inputMode="numeric" value={code} onChange={(event) => setCode(event.target.value)} required maxLength={8} className="mt-1.5 w-full rounded-xl border border-slate-300 px-4 py-3.5 text-sm tracking-[0.3em] outline-none focus:border-orange-500 focus:ring-4 focus:ring-orange-100" /></label>}
          {error && <p role="alert" className="rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-700">{error}</p>}
          <button type="submit" disabled={busy} className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-orange-600 px-4 py-3.5 text-sm font-bold text-white hover:bg-orange-700 disabled:opacity-60">{busy ? 'Please wait…' : sent ? 'Verify and continue' : 'Send verification code'} <ArrowRight className="h-4 w-4" /></button>
          {sent && <button type="button" onClick={() => { setSent(false); setCode(''); }} className="w-full text-sm font-semibold text-slate-500 hover:text-slate-900">Change contact method</button>}
        </form>
      </section>
    </main>
  );
}
