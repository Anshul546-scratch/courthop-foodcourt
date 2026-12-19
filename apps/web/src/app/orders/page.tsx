'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { ArrowRight, ReceiptText } from 'lucide-react';
import { formatMoney, type ParentOrder } from '@foodcourt/shared';
import { Navbar } from '@/components/Navbar';
import { StatusPill } from '@/components/StatusPill';
import { apiClient } from '@/lib/client';

export default function OrdersListPage() {
  const [orders, setOrders] = useState<ParentOrder[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    apiClient
      .listRecentOrders()
      .then((res) => setOrders(res.orders))
      .catch((err) =>
        setError(err instanceof Error ? err.message : 'Failed to load orders'),
      )
      .finally(() => setLoading(false));
  }, []);

  return (
    <div className="min-h-screen bg-slate-50">
      <Navbar />
      <main className="mx-auto max-w-4xl px-4 py-8 sm:px-6">
        <div className="flex items-center justify-between">
          <div>
            <h1 className="text-2xl font-bold text-slate-900">
              Recent Food Court Orders
            </h1>
            <p className="mt-1 text-sm text-slate-500">
              Track pickup tokens and live kitchen progress across every outlet.
            </p>
          </div>
          <Link
            href="/order"
            className="rounded-xl bg-orange-600 px-4 py-2 text-sm font-semibold text-white hover:bg-orange-700"
          >
            New Order
          </Link>
        </div>

        {error && (
          <div className="mt-4 rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-800">
            {error}
          </div>
        )}

        {loading ? (
          <div className="mt-6 rounded-2xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-500">
            Loading orders...
          </div>
        ) : orders.length === 0 ? (
          <div className="mt-6 rounded-2xl border border-dashed border-slate-300 bg-white p-10 text-center">
            <ReceiptText className="mx-auto h-10 w-10 text-slate-300" />
            <p className="mt-3 text-base font-semibold text-slate-800">
              No orders placed yet
            </p>
            <p className="mt-1 text-sm text-slate-500">
              Explore a mall food court, add dishes from one or more outlets,
              and complete payment to see live order tracking.
            </p>
          </div>
        ) : (
          <div className="mt-6 space-y-4">
            {orders.map((order) => (
              <Link
                key={order.id}
                href={`/orders/${order.id}`}
                className="block rounded-2xl border border-slate-200 bg-white p-5 shadow-sm transition hover:border-orange-300 hover:shadow-md"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="font-mono text-xs font-bold text-slate-500">
                        {order.id}
                      </span>
                      <span
                        className={`rounded-full px-2 py-0.5 text-[11px] font-bold ${
                          order.paymentStatus === 'PAID'
                            ? 'bg-emerald-100 text-emerald-800'
                            : order.paymentStatus === 'FAILED'
                              ? 'bg-rose-100 text-rose-800'
                              : 'bg-amber-100 text-amber-800'
                        }`}
                      >
                        {order.paymentStatus}
                      </span>
                    </div>
                    <h2 className="mt-1 text-base font-bold text-slate-900">
                      {order.mallName} · {order.customerName}
                    </h2>
                  </div>

                  <div className="flex items-center gap-3">
                    <span className="text-base font-bold text-slate-900">
                      {formatMoney(order.totalCents)}
                    </span>
                    <ArrowRight className="h-4 w-4 text-slate-400" />
                  </div>
                </div>

                {order.outletOrders.length > 0 && (
                  <div className="mt-3 flex flex-wrap gap-2 border-t border-slate-100 pt-3">
                    {order.outletOrders.map((sub) => (
                      <div
                        key={sub.id}
                        className="inline-flex items-center gap-2 rounded-xl bg-slate-50 px-3 py-1.5 text-xs"
                      >
                        <span className="font-bold text-slate-900">
                          {sub.pickupToken}
                        </span>
                        <span className="text-slate-600">{sub.outletName}</span>
                        <StatusPill status={sub.status} />
                      </div>
                    ))}
                  </div>
                )}
              </Link>
            ))}
          </div>
        )}
      </main>
    </div>
  );
}
