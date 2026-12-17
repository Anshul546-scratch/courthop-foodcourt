'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { ArrowLeft, ArrowRight, ChefHat, Store } from 'lucide-react';
import type { Mall } from '@foodcourt/shared';
import { apiClient } from '@/lib/client';

export default function VendorApplicationPage() {
  const [outletName, setOutletName] = useState('');
  const [outletAddress, setOutletAddress] = useState('');
  const [pincode, setPincode] = useState('');
  const [city, setCity] = useState('');
  const [foodCourts, setFoodCourts] = useState<Mall[]>([]);
  const [mallId, setMallId] = useState('');
  const [newFoodCourtName, setNewFoodCourtName] = useState('');
  const [newFoodCourtAddress, setNewFoodCourtAddress] = useState('');
  const [cuisines, setCuisines] = useState('');
  const [contactName, setContactName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [loginId, setLoginId] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [submitted, setSubmitted] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    setMallId('');
    setFoodCourts([]);
    setError(null);
    if (!/^\d{6}$/.test(pincode)) return;
    apiClient.listFoodCourtsByPincode(pincode)
      .then(({ foodCourts: results }) => {
        if (active) setFoodCourts(results);
      })
      .catch((err) => {
        if (active) setError(err instanceof Error ? err.message : 'Unable to search food courts');
      });
    return () => {
      active = false;
    };
  }, [pincode]);

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    setBusy(true);
    try {
      const { application } = await apiClient.submitVendorApplication({
        outletName,
        outletAddress,
        pincode,
        city,
        mallId: mallId || undefined,
        newFoodCourtName: mallId ? undefined : newFoodCourtName,
        newFoodCourtAddress: mallId ? undefined : newFoodCourtAddress,
        cuisines: cuisines.split(',').map((entry) => entry.trim()).filter(Boolean),
        contactName,
        email,
        phone,
        loginId,
        password,
      });
      setSubmitted(application.id);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to submit application');
    } finally {
      setBusy(false);
    }
  }

  const fieldClass = 'mt-1.5 w-full rounded-xl border border-slate-300 bg-white px-3.5 py-3 text-sm text-slate-950 outline-none placeholder:text-slate-400 focus:border-orange-500 focus:ring-4 focus:ring-orange-100';
  const labelClass = 'block text-sm font-semibold text-slate-700';

  return (
    <main className="min-h-screen bg-slate-50">
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex max-w-5xl items-center justify-between px-5 py-4">
          <Link href="/" className="flex items-center gap-2.5">
            <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-orange-600 text-white"><Store className="h-5 w-5" /></span>
            <span className="text-lg font-extrabold text-slate-950">ShopHop</span>
          </Link>
          <Link href="/vendor/login" className="text-sm font-semibold text-slate-600 hover:text-slate-950">Already a vendor? Sign in</Link>
        </div>
      </header>

      <div className="mx-auto max-w-3xl px-4 py-8 sm:px-6">
        <Link href="/vendor/login" className="inline-flex items-center gap-1.5 text-sm font-semibold text-slate-500 hover:text-slate-900">
          <ArrowLeft className="h-4 w-4" /> Vendor sign in
        </Link>
        {submitted ? (
          <section className="mt-5 rounded-3xl border border-slate-200 bg-white p-8 text-center shadow-sm sm:p-12">
            <span className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-emerald-50 text-emerald-700"><ChefHat className="h-7 w-7" /></span>
            <p className="mt-5 text-xs font-bold uppercase tracking-[0.16em] text-emerald-700">Application submitted</p>
            <h1 className="mt-2 text-3xl font-black text-slate-950">Thanks for applying</h1>
            <p className="mx-auto mt-3 max-w-lg text-sm leading-6 text-slate-600">
              ShopHop will review your outlet and food court details. Your login ID is reserved, but access is enabled only after admin approval.
            </p>
            <p className="mt-5 rounded-xl bg-slate-50 px-4 py-3 font-mono text-xs text-slate-500">Request reference: {submitted}</p>
            <Link href="/vendor/login" className="mt-6 inline-flex items-center gap-2 rounded-xl bg-orange-600 px-5 py-3 text-sm font-bold text-white hover:bg-orange-700">Back to sign in <ArrowRight className="h-4 w-4" /></Link>
          </section>
        ) : (
          <section className="mt-5 rounded-3xl border border-slate-200 bg-white p-6 shadow-sm sm:p-9">
            <div className="inline-flex items-center gap-2 rounded-full bg-orange-50 px-3 py-1 text-xs font-bold uppercase tracking-wider text-orange-800"><ChefHat className="h-4 w-4" /> Vendor application</div>
            <h1 className="mt-4 text-3xl font-black tracking-tight text-slate-950">List your outlet</h1>
            <p className="mt-2 text-sm leading-6 text-slate-500">Submit your outlet and food court details for ShopHop admin review. You can add dishes and prices after approval.</p>

            <form onSubmit={handleSubmit} className="mt-7 space-y-7">
              <fieldset className="space-y-4">
                <legend className="text-base font-bold text-slate-900">Outlet details</legend>
                <div className="grid gap-4 sm:grid-cols-2">
                  <label className={labelClass}>Outlet name<input className={fieldClass} value={outletName} onChange={(e) => setOutletName(e.target.value)} required maxLength={80} /></label>
                  <label className={labelClass}>Outlet address<input className={fieldClass} value={outletAddress} onChange={(e) => setOutletAddress(e.target.value)} required maxLength={180} placeholder="Unit, floor, mall or street" /></label>
                  <label className={labelClass}>Pincode<input className={fieldClass} inputMode="numeric" pattern="[0-9]{6}" maxLength={6} value={pincode} onChange={(e) => setPincode(e.target.value.replace(/\D/g, ''))} required placeholder="6-digit pincode" /></label>
                  <label className={labelClass}>City<input className={fieldClass} value={city} onChange={(e) => setCity(e.target.value)} required maxLength={60} /></label>
                </div>
                <label className={labelClass}>Cuisines offered <span className="font-normal text-slate-400">(comma-separated)</span><input className={fieldClass} value={cuisines} onChange={(e) => setCuisines(e.target.value)} required placeholder="e.g. South Indian, Breakfast, Beverages" /></label>
              </fieldset>

              <fieldset className="space-y-4 border-t border-slate-100 pt-6">
                <legend className="text-base font-bold text-slate-900">Food court</legend>
                <p className="text-sm text-slate-500">{pincode.length === 6 ? `Food courts matching ${pincode}` : 'Enter a 6-digit pincode to find food courts already on ShopHop.'}</p>
                {foodCourts.length > 0 && (
                  <label className={labelClass}>Choose an existing food court
                    <select className={fieldClass} value={mallId} onChange={(e) => setMallId(e.target.value)}>
                      <option value="">I need to add a food court</option>
                      {foodCourts.map((court) => <option key={court.id} value={court.id}>{court.name} · {court.city}</option>)}
                    </select>
                  </label>
                )}
                {!mallId && (
                  <div className="grid gap-4 sm:grid-cols-2">
                    <label className={labelClass}>New food court name<input className={fieldClass} value={newFoodCourtName} onChange={(e) => setNewFoodCourtName(e.target.value)} required maxLength={100} /></label>
                    <label className={labelClass}>Food court address<input className={fieldClass} value={newFoodCourtAddress} onChange={(e) => setNewFoodCourtAddress(e.target.value)} required maxLength={180} /></label>
                  </div>
                )}
                {pincode.length === 6 && foodCourts.length === 0 && <p className="rounded-xl bg-amber-50 px-3.5 py-3 text-sm text-amber-800">No existing food courts for this pincode. Add the food court name and address above; it will be reviewed with your outlet.</p>}
              </fieldset>

              <fieldset className="space-y-4 border-t border-slate-100 pt-6">
                <legend className="text-base font-bold text-slate-900">Contact & login</legend>
                <div className="grid gap-4 sm:grid-cols-2">
                  <label className={labelClass}>Contact person<input className={fieldClass} value={contactName} onChange={(e) => setContactName(e.target.value)} required maxLength={80} /></label>
                  <label className={labelClass}>Email<input type="email" autoComplete="email" className={fieldClass} value={email} onChange={(e) => setEmail(e.target.value)} required /></label>
                  <label className={labelClass}>Mobile number<input type="tel" autoComplete="tel" className={fieldClass} value={phone} onChange={(e) => setPhone(e.target.value)} required /></label>
                  <label className={labelClass}>Choose login ID<input className={fieldClass} autoComplete="username" value={loginId} onChange={(e) => setLoginId(e.target.value)} required minLength={4} maxLength={32} pattern="[A-Za-z0-9._-]+" placeholder="letters, numbers, . _ -" /></label>
                  <label className={`${labelClass} sm:col-span-2`}>Create password<input type="password" autoComplete="new-password" className={fieldClass} value={password} onChange={(e) => setPassword(e.target.value)} required minLength={10} maxLength={128} /><span className="mt-1 block text-xs font-normal text-slate-500">At least 10 characters. Your password is stored as a salted hash.</span></label>
                </div>
              </fieldset>

              {error && <p role="alert" className="rounded-xl bg-rose-50 px-4 py-3 text-sm text-rose-700">{error}</p>}
              <button type="submit" disabled={busy} className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-orange-600 px-5 py-3.5 text-sm font-bold text-white hover:bg-orange-700 disabled:opacity-60 sm:w-auto">
                {busy ? 'Submitting…' : 'Submit for approval'} <ArrowRight className="h-4 w-4" />
              </button>
            </form>
          </section>
        )}
      </div>
    </main>
  );
}
