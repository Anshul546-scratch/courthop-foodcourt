'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Check, LogOut, MapPin, X } from 'lucide-react';
import type { VendorApplication } from '@foodcourt/shared';
import { apiClient } from '@/lib/client';
import { clearAdminSession, getAdminSession } from '@/lib/vendor-session';

export default function VendorApprovalsPage() {
  const router = useRouter();
  const [checked, setChecked] = useState(false);
  const [applications, setApplications] = useState<VendorApplication[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  useEffect(() => {
    if (!getAdminSession()) {
      router.replace('/admin/login');
      return;
    }
    setChecked(true);
    apiClient.listVendorApplications()
      .then(({ applications: items }) => setApplications(items))
      .catch((err) => setError(err instanceof Error ? err.message : 'Unable to load applications'));
  }, [router]);

  async function decide(id: string, decision: 'APPROVED' | 'REJECTED') {
    setError(null);
    setBusyId(id);
    try {
      const { application } = await apiClient.decideVendorApplication(id, decision);
      setApplications((current) => current.map((item) => item.id === id ? application : item));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to review application');
    } finally {
      setBusyId(null);
    }
  }

  if (!checked) return <main className="grid min-h-screen place-items-center text-sm text-slate-500">Opening approvals…</main>;
  const pending = applications.filter((application) => application.status === 'PENDING');

  return (
    <main className="min-h-screen bg-slate-100">
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-5 py-4">
          <div>
            <p className="text-xs font-bold uppercase tracking-[0.16em] text-indigo-700">ShopHop admin</p>
            <h1 className="mt-1 text-xl font-black text-slate-950">Vendor approvals</h1>
          </div>
          <button
            type="button"
            onClick={async () => {
              try { await apiClient.logoutAdmin(); } finally {
                clearAdminSession();
                router.replace('/admin/login');
              }
            }}
            className="inline-flex items-center gap-2 rounded-xl border border-slate-200 px-3.5 py-2 text-sm font-semibold text-slate-600 hover:bg-slate-50"
          ><LogOut className="h-4 w-4" /> Sign out</button>
        </div>
      </header>

      <div className="mx-auto max-w-6xl px-4 py-8 sm:px-6">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h2 className="text-2xl font-black text-slate-950">Outlet applications</h2>
            <p className="mt-1 text-sm text-slate-500">Approving an application adds its food court (if new), creates the outlet, and activates the vendor’s login.</p>
          </div>
          <span className="rounded-full bg-amber-100 px-3 py-1.5 text-sm font-bold text-amber-800">{pending.length} pending</span>
        </div>
        {error && <p role="alert" className="mt-5 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">{error}</p>}
        {pending.length === 0 ? (
          <div className="mt-6 rounded-2xl border border-dashed border-slate-300 bg-white p-12 text-center">
            <p className="font-bold text-slate-800">No pending applications</p>
            <p className="mt-1 text-sm text-slate-500">New vendor requests will show up here.</p>
          </div>
        ) : (
          <div className="mt-6 space-y-4">
            {pending.map((application) => (
              <article key={application.id} className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6">
                <div className="flex flex-col gap-5 lg:flex-row lg:items-start lg:justify-between">
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="text-lg font-black text-slate-950">{application.outletName}</h3>
                      <span className="rounded-full bg-amber-50 px-2.5 py-1 text-[11px] font-bold text-amber-800">PENDING REVIEW</span>
                    </div>
                    <p className="mt-1 text-sm text-slate-600">{application.outletAddress}</p>
                    <p className="mt-3 inline-flex items-center gap-1.5 text-sm font-semibold text-slate-800"><MapPin className="h-4 w-4 text-orange-600" />{application.foodCourtName ?? application.newFoodCourtName} · {application.city} {application.pincode}</p>
                    {application.newFoodCourtAddress && <p className="mt-1 text-sm text-slate-500">New food court address: {application.newFoodCourtAddress}</p>}
                    <div className="mt-3 flex flex-wrap gap-1.5">{application.cuisines.map((cuisine) => <span key={cuisine} className="rounded-full bg-slate-100 px-2.5 py-1 text-xs font-semibold text-slate-700">{cuisine}</span>)}</div>
                    {application.cuisineSubcategories && Object.entries(application.cuisineSubcategories).map(([cuisine, subcategories]) => subcategories.length > 0 && <p key={cuisine} className="mt-2 text-xs text-slate-600"><span className="font-semibold">{cuisine}:</span> {subcategories.join(', ')}</p>)}
                    {application.newFoodCourtLatitude != null && application.newFoodCourtLongitude != null && <p className="mt-2 text-xs text-slate-500">Food court pin: {application.newFoodCourtLatitude}, {application.newFoodCourtLongitude}</p>}
                    <div className="mt-4 grid gap-1 text-sm text-slate-600 sm:grid-cols-2">
                      <p><span className="font-semibold text-slate-800">Contact:</span> {application.contactName}</p>
                      <p><span className="font-semibold text-slate-800">Login ID:</span> {application.loginId}</p>
                      <p>{application.email}</p>
                      <p>{application.phone}</p>
                    </div>
                  </div>
                  <div className="flex shrink-0 gap-2">
                    <button disabled={busyId === application.id} onClick={() => decide(application.id, 'REJECTED')} className="inline-flex items-center gap-1.5 rounded-xl border border-rose-200 px-4 py-2.5 text-sm font-bold text-rose-700 hover:bg-rose-50 disabled:opacity-50"><X className="h-4 w-4" /> Reject</button>
                    <button disabled={busyId === application.id} onClick={() => decide(application.id, 'APPROVED')} className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-700 px-4 py-2.5 text-sm font-bold text-white hover:bg-emerald-800 disabled:opacity-50"><Check className="h-4 w-4" /> Approve</button>
                  </div>
                </div>
              </article>
            ))}
          </div>
        )}
      </div>
    </main>
  );
}
