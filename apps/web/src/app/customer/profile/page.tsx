'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { LogOut } from 'lucide-react';
import type { CustomerIdentity, ParentOrder } from '@foodcourt/shared';
import { formatMoney } from '@foodcourt/shared';
import { apiClient } from '@/lib/client';
import { clearCustomerSession, getCustomerSession } from '@/lib/vendor-session';

export default function CustomerProfilePage() {
  const router = useRouter();
  const [customer, setCustomer] = useState<CustomerIdentity | null>(null);
  const [orders, setOrders] = useState<ParentOrder[]>([]);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!getCustomerSession()) {
      router.replace('/customer/login');
      return;
    }
    Promise.all([apiClient.getCustomer(), apiClient.listCustomerOrders()])
      .then(([identity, history]) => {
        setCustomer(identity.customer);
        setOrders(history.orders);
      })
      .catch((err) => setError(err instanceof Error ? err.message : 'Unable to load your account'));
  }, [router]);

  async function signOut() {
    try {
      await apiClient.logoutCustomer();
    } finally {
      clearCustomerSession();
      router.replace('/');
    }
  }

  return (
    <main className="min-h-screen bg-slate-50">
      <header className="border-b border-slate-200 bg-white"><div className="mx-auto flex max-w-5xl items-center justify-between px-5 py-4"><Link href="/order" className="text-xl font-black text-slate-950">ShopHop</Link><button onClick={signOut} className="inline-flex items-center gap-2 rounded-xl border border-slate-200 px-3 py-2 text-sm font-bold text-slate-600"><LogOut className="h-4 w-4" /> Sign out</button></div></header>
      <div className="mx-auto max-w-5xl px-4 py-8 sm:px-6">
        <section className="rounded-2xl border border-slate-200 bg-white p-6"><p className="text-xs font-bold uppercase tracking-wider text-orange-700">Customer profile</p><h1 className="mt-2 text-2xl font-black text-slate-950">{customer?.displayName || 'Your account'}</h1><p className="mt-2 text-sm text-slate-600">{customer?.email ?? customer?.phone ?? 'Loading verified contact…'}</p></section>
        <section className="mt-6 rounded-2xl border border-slate-200 bg-white p-6"><h2 className="text-lg font-black text-slate-950">Your orders</h2>{error && <p role="alert" className="mt-3 text-sm text-rose-700">{error}</p>}{orders.length === 0 ? <p className="mt-3 text-sm text-slate-500">Your completed and current orders will appear here.</p> : <div className="mt-4 divide-y divide-slate-100">{orders.map((order) => <Link key={order.id} href={`/orders/${order.id}`} className="flex items-center justify-between gap-4 py-4"><div><p className="font-bold text-slate-900">Order {order.id}</p><p className="mt-1 text-xs text-slate-500">{new Date(order.createdAt).toLocaleString()} · {order.paymentStatus}</p></div><span className="font-bold text-slate-900">{formatMoney(order.totalCents)}</span></Link>)}</div>}</section>
      </div>
    </main>
  );
}
