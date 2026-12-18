'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import type { AdminOverview } from '@foodcourt/shared';
import { apiClient } from '@/lib/client';
import { getAdminSession } from '@/lib/vendor-session';

export default function AdminDashboardPage() {
  const router = useRouter();
  const [overview, setOverview] = useState<AdminOverview | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!getAdminSession()) {
      router.replace('/admin/login');
      return;
    }
    apiClient.getAdminOverview().then(({ overview: data }) => setOverview(data))
      .catch((err) => setError(err instanceof Error ? err.message : 'Unable to load admin dashboard'));
  }, [router]);

  return (
    <main className="min-h-screen bg-slate-100">
      <header className="border-b border-slate-200 bg-white"><div className="mx-auto flex max-w-6xl items-center justify-between px-5 py-4"><div><p className="text-xs font-bold uppercase tracking-wider text-indigo-700">ShopHop admin</p><h1 className="mt-1 text-xl font-black text-slate-950">Platform dashboard</h1></div><Link href="/admin/approvals" className="rounded-xl bg-indigo-700 px-4 py-2.5 text-sm font-bold text-white">Applications ({overview?.pendingApplications ?? 0})</Link></div></header>
      <div className="mx-auto max-w-6xl space-y-6 px-4 py-7 sm:px-6">
        {error && <p role="alert" className="rounded-xl bg-rose-50 p-4 text-sm text-rose-700">{error}</p>}
        <section className="grid gap-4 sm:grid-cols-3">{[['Customers', overview?.customers.length], ['Outlets', overview?.outlets.length], ['Food courts', overview?.foodCourts.length]].map(([label, count]) => <article key={label} className="rounded-2xl border border-slate-200 bg-white p-5"><p className="text-sm font-semibold text-slate-500">{label}</p><p className="mt-2 text-3xl font-black text-slate-950">{count ?? '—'}</p></article>)}</section>
        <section className="rounded-2xl border border-slate-200 bg-white p-5"><h2 className="text-lg font-black text-slate-950">Outlets</h2><div className="mt-4 overflow-x-auto"><table className="w-full min-w-[600px] text-left text-sm"><thead className="text-xs uppercase text-slate-500"><tr><th className="py-2">Outlet</th><th>Food court</th><th>Stall</th><th>Approval</th><th>Availability</th></tr></thead><tbody className="divide-y divide-slate-100">{overview?.outlets.map((outlet) => <tr key={outlet.id}><td className="py-3 font-semibold">{outlet.name}</td><td>{outlet.mallName}</td><td>{outlet.stallCode}</td><td>{outlet.approved ? 'Approved' : 'Not approved'}</td><td>{outlet.isOpen ? 'Live' : 'Offline'}</td></tr>)}</tbody></table></div></section>
        <section className="rounded-2xl border border-slate-200 bg-white p-5"><h2 className="text-lg font-black text-slate-950">Food courts</h2><div className="mt-4 grid gap-3 sm:grid-cols-2">{overview?.foodCourts.map((court) => <article key={court.id} className="rounded-xl border border-slate-100 p-4"><p className="font-bold">{court.name}</p><p className="mt-1 text-sm text-slate-500">{court.city} · {court.pincode} · {court.address}</p></article>)}</div></section>
        <section className="rounded-2xl border border-slate-200 bg-white p-5"><h2 className="text-lg font-black text-slate-950">Customers</h2><div className="mt-4 overflow-x-auto"><table className="w-full min-w-[500px] text-left text-sm"><thead className="text-xs uppercase text-slate-500"><tr><th className="py-2">Verified contact</th><th>Joined</th></tr></thead><tbody className="divide-y divide-slate-100">{overview?.customers.map((customer) => <tr key={customer.id}><td className="py-3">{customer.email ?? customer.phone}</td><td>{new Date(customer.createdAt).toLocaleDateString()}</td></tr>)}</tbody></table></div></section>
      </div>
    </main>
  );
}
