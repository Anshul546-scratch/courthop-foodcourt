'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import {
  ArrowLeft,
  CheckCircle2,
  Clock,
  Radio,
  Receipt,
} from 'lucide-react';
import {
  formatMoney,
  type OrderStatus,
  type OrderStreamEvent,
  type ParentOrder,
} from '@foodcourt/shared';
import { Navbar } from '@/components/Navbar';
import { StatusPill } from '@/components/StatusPill';
import { apiClient } from '@/lib/client';

const STEPS: Array<{ status: OrderStatus; label: string }> = [
  { status: 'NEW', label: 'Sent to Outlet' },
  { status: 'ACCEPTED', label: 'Accepted' },
  { status: 'PREPARING', label: 'Preparing' },
  { status: 'READY_FOR_PICKUP', label: 'Ready' },
  { status: 'COMPLETED', label: 'Picked Up' },
];

function stepIndex(status: OrderStatus): number {
  return STEPS.findIndex((s) => s.status === status);
}

export default function OrderDetailPage() {
  const params = useParams<{ orderId: string }>();
  const orderId = params.orderId;
  const [order, setOrder] = useState<ParentOrder | null>(null);
  const [streamConnected, setStreamConnected] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notification, setNotification] = useState<string | null>(null);

  useEffect(() => {
    apiClient
      .getOrder(orderId)
      .then((res) => setOrder(res.order))
      .catch((err) =>
        setError(err instanceof Error ? err.message : 'Failed to load order'),
      );
  }, [orderId]);

  useEffect(() => {
    let active = true;
    let source: EventSource | undefined;
    apiClient.createOrderStreamToken(orderId).then(({ token }) => {
      if (!active) return;
      source = new EventSource(apiClient.orderStreamUrl(orderId, token));
      source.onopen = () => setStreamConnected(true);
      source.onerror = () => setStreamConnected(false);
      source.onmessage = (evt) => {
      try {
        const event = JSON.parse(evt.data) as OrderStreamEvent;
        if (event.type === 'connected') {
          setStreamConnected(true);
          return;
        }
        if (event.type === 'order.created' || event.type === 'order.updated') {
          const incoming = event.outletOrder;
          if (event.type === 'order.updated') {
            setNotification(`${incoming.outletName}: ${incoming.status.replaceAll('_', ' ')}`);
          }
          setOrder((prev) => {
            if (!prev) return prev;
            const exists = prev.outletOrders.some((o) => o.id === incoming.id);
            const nextOutletOrders = exists
              ? prev.outletOrders.map((o) => (o.id === incoming.id ? incoming : o))
              : [...prev.outletOrders, incoming];
            return { ...prev, outletOrders: nextOutletOrders };
          });
        }
      } catch {
        setError('Received an unreadable order update');
      }
      };
    }).catch((err) => {
      if (active) setError(err instanceof Error ? err.message : 'Unable to start live updates');
    });
    return () => {
      active = false;
      source?.close();
    };
  }, [orderId]);

  return (
    <div className="min-h-screen bg-slate-50">
      <Navbar />
      <main className="mx-auto max-w-4xl px-4 py-8 sm:px-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <Link
            href="/orders"
            className="inline-flex items-center gap-1.5 text-sm font-semibold text-slate-600 hover:text-slate-900"
          >
            <ArrowLeft className="h-4 w-4" />
            All Orders
          </Link>

          <div
            className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-semibold ${
              streamConnected
                ? 'bg-emerald-100 text-emerald-800'
                : 'bg-slate-200 text-slate-600'
            }`}
          >
            <Radio className="h-3.5 w-3.5" />
            {streamConnected ? 'Live Status Connected' : 'Connecting...'}
          </div>
        </div>

        {error && (
          <div className="mt-4 rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-800">
            {error}
          </div>
        )}
        {notification && <div role="status" className="mt-4 rounded-xl border border-orange-200 bg-orange-50 p-4 text-sm text-orange-800">Order update: {notification}</div>}

        {!order ? (
          <div className="mt-6 rounded-2xl border border-slate-200 bg-white p-10 text-center text-sm text-slate-500">
            Loading live order tracker...
          </div>
        ) : (
          <div className="mt-5 space-y-6">
            {/* Consolidated Payment Receipt */}
            <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
              <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <div>
                  <div className="flex items-center gap-2">
                    <CheckCircle2 className="h-5 w-5 text-emerald-600" />
                    <h1 className="text-xl font-bold text-slate-900">
                      Order Confirmed · {order.mallName}
                    </h1>
                  </div>
                  <p className="mt-1 text-xs text-slate-500">
                    Order ID <span className="font-mono">{order.id}</span> ·{' '}
                    {order.customerName} ({order.customerPhone})
                  </p>
                </div>

                <div className="text-left sm:text-right">
                  <div className="text-lg font-bold text-slate-900">
                    {formatMoney(order.totalCents)}
                  </div>
                  {order.payment && (
                    <div className="text-xs text-emerald-700">
                      Paid via {order.payment.method} ·{' '}
                      <span className="font-mono">{order.payment.providerRef}</span>
                    </div>
                  )}
                </div>
              </div>
            </section>

            {/* Split Outlet Orders + Pickup Tokens */}
            <div className="space-y-4">
              <div className="flex items-center justify-between">
                <h2 className="text-base font-bold text-slate-900">
                  Pickup Tokens by Outlet ({order.outletOrders.length})
                </h2>
                <Link
                  href="/vendor"
                  className="text-xs font-semibold text-orange-600 hover:underline"
                >
                  Open Outlet Order Book →
                </Link>
              </div>

              {order.outletOrders.map((sub) => {
                const currentStep = stepIndex(sub.status);
                return (
                  <div
                    key={sub.id}
                    className={`rounded-2xl border bg-white p-5 shadow-sm transition ${
                      sub.status === 'READY_FOR_PICKUP'
                        ? 'border-emerald-400 ring-2 ring-emerald-500/20'
                        : 'border-slate-200'
                    }`}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-4">
                      <div>
                        <div className="flex items-center gap-2">
                          <span className="rounded-lg bg-slate-900 px-3 py-1 font-mono text-sm font-bold text-white">
                            Token #{sub.pickupToken}
                          </span>
                          <span className="text-base font-bold text-slate-900">
                            {sub.outletName}
                          </span>
                          <span className="text-xs text-slate-500">
                            (Stall {sub.stallCode})
                          </span>
                        </div>
                        <div className="mt-1.5 inline-flex items-center gap-1.5 text-xs text-slate-500">
                          <Clock className="h-3.5 w-3.5" />
                          Est. prep {sub.estimatedPrepMins} mins
                        </div>
                      </div>

                      <StatusPill status={sub.status} />
                    </div>

                    {/* Stepper */}
                    {sub.status !== 'REJECTED' ? (
                      <div className="mt-4 grid grid-cols-5 gap-2">
                        {STEPS.map((s, idx) => {
                          const reached = idx <= currentStep;
                          return (
                            <div key={s.status} className="space-y-1.5">
                              <div
                                className={`h-2 rounded-full transition ${
                                  reached ? 'bg-orange-500' : 'bg-slate-200'
                                }`}
                              />
                              <div
                                className={`text-[11px] font-medium ${
                                  reached ? 'text-slate-900' : 'text-slate-400'
                                }`}
                              >
                                {s.label}
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    ) : (
                      <div className="mt-3 rounded-xl bg-rose-50 px-3 py-2 text-xs font-medium text-rose-800">
                        This outlet had to reject the sub-order. Refund initiated
                        automatically.
                      </div>
                    )}

                    {/* Items */}
                    <div className="mt-4 space-y-1.5 rounded-xl bg-slate-50 p-3">
                      {sub.items.map((item) => (
                        <div
                          key={item.id}
                          className="flex items-center justify-between text-xs"
                        >
                          <div>
                            <span className="font-bold text-slate-900">
                              {item.quantity}x
                            </span>{' '}
                            <span className="text-slate-700">{item.itemName}</span>
                            {item.notes && (
                              <span className="ml-2 italic text-slate-500">
                                ({item.notes})
                              </span>
                            )}
                          </div>
                          <span className="font-semibold text-slate-800">
                            {formatMoney(item.unitPriceCents * item.quantity)}
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Bill Breakdown */}
            <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
              <div className="flex items-center gap-2 text-sm font-bold text-slate-900">
                <Receipt className="h-4 w-4 text-slate-500" />
                Payment Summary
              </div>
              <div className="mt-3 space-y-1.5 text-xs text-slate-600">
                <div className="flex justify-between">
                  <span>Items Subtotal</span>
                  <span>{formatMoney(order.subtotalCents)}</span>
                </div>
                <div className="flex justify-between">
                  <span>GST included in item prices</span>
                  <span>{formatMoney(order.taxCents)}</span>
                </div>
                <div className="flex justify-between">
                  <span>Platform Fee</span>
                  <span>{formatMoney(order.platformFeeCents)}</span>
                </div>
                <div className="flex justify-between border-t border-slate-100 pt-2 text-sm font-bold text-slate-900">
                  <span>Total Paid</span>
                  <span>{formatMoney(order.totalCents)}</span>
                </div>
              </div>
            </section>
          </div>
        )}
      </main>
    </div>
  );
}
