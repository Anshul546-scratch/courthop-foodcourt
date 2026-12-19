'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import type { OutletOrderRecord, VendorProfile, VendorReport } from '@foodcourt/shared';
import { formatMoney } from '@foodcourt/shared';
import { Navbar } from '@/components/Navbar';
import { apiClient } from '@/lib/client';
import { getVendorSession } from '@/lib/vendor-session';

export default function VendorReportsPage() {
  const router = useRouter();
  const [profile, setProfile] = useState<VendorProfile | null>(null);
  const [report, setReport] = useState<VendorReport | null>(null);
  const [orders, setOrders] = useState<OutletOrderRecord[]>([]);
  const [error, setError] = useState<string | null>(null);
  const today = new Date();
  const [to, setTo] = useState(today.toISOString().slice(0, 10));
  const [from, setFrom] = useState(new Date(today.getTime() - 29 * 86400000).toISOString().slice(0, 10));

  useEffect(() => {
    if (!getVendorSession()) {
      router.replace('/vendor/login');
      return;
    }
    apiClient.getVendorProfile().then(({ profile: data }) => setProfile(data))
      .catch((err) => setError(err instanceof Error ? err.message : 'Unable to load outlet'));
  }, [router]);

  useEffect(() => {
    if (!getVendorSession()) return;
    if (!from || !to) {
      setReport(null);
      setOrders([]);
      setError('Select both report dates.');
      return;
    }
    let active = true;
    const start = new Date(`${from}T00:00:00`).toISOString();
    const end = new Date(`${to}T23:59:59.999`).toISOString();
    Promise.all([apiClient.getVendorReport(start, end), apiClient.listVendorReportOrders(start, end)])
      .then(([summary, history]) => {
        if (!active) return;
        setReport(summary.report);
        setOrders(history.orders);
        setError(null);
      })
      .catch((err) => {
        if (!active) return;
        setReport(null);
        setOrders([]);
        setError(err instanceof Error ? err.message : 'Unable to load report');
      });
    return () => { active = false; };
  }, [from, to]);

  return <main className="min-h-screen bg-slate-100"><Navbar /><div className="mx-auto max-w-6xl px-4 py-8 sm:px-6"><p className="text-xs font-bold uppercase tracking-wider text-orange-700">Vendor reports</p><h1 className="mt-1 text-2xl font-black text-slate-950">{profile?.outlet.name ?? 'Sales and orders'}</h1><section className="mt-5 flex flex-wrap gap-3 rounded-2xl border border-slate-200 bg-white p-5"><label className="text-sm font-semibold">From<input type="date" value={from} onChange={(event) => setFrom(event.target.value)} className="mt-1 block rounded-lg border border-slate-300 px-3 py-2" /></label><label className="text-sm font-semibold">To<input type="date" value={to} onChange={(event) => setTo(event.target.value)} className="mt-1 block rounded-lg border border-slate-300 px-3 py-2" /></label></section>{error && <p role="alert" className="mt-4 rounded-xl bg-rose-50 p-4 text-sm text-rose-700">{error}</p>}<section className="mt-5 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">{[['Orders', report?.orderCount], ['Completed', report?.completedCount], ['Rejected', report?.rejectedCount], ['Items sold', report?.itemsSold], ['Sales', report ? formatMoney(report.salesCents) : '—']].map(([label, value]) => <article key={label} className="rounded-2xl border border-slate-200 bg-white p-5"><p className="text-sm font-semibold text-slate-500">{label}</p><p className="mt-2 text-2xl font-black text-slate-950">{value ?? '—'}</p></article>)}</section><section className="mt-5 rounded-2xl border border-slate-200 bg-white p-5"><h2 className="font-bold text-slate-950">Order details</h2>{orders.length === 0 ? <p className="mt-3 text-sm text-slate-500">No orders in this period.</p> : <div className="mt-3 divide-y divide-slate-100">{orders.map((order) => <article key={order.id} className="py-3"><div className="flex justify-between gap-3"><p className="text-sm font-bold">{order.id} · {order.customerName}</p><span className="text-sm font-bold">{formatMoney(order.subtotalCents)}</span></div><p className="mt-1 text-xs text-slate-600">{order.items.map((item) => `${item.quantity}× ${item.itemName}`).join(', ')}</p><p className="mt-1 text-xs text-slate-500">{new Date(order.createdAt).toLocaleString()} · {order.status.replaceAll('_', ' ')}</p></article>)}</div>}</section></div></main>;
}
