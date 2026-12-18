'use client';

import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  BellRing,
  Check,
  ChefHat,
  Clock,
  LogOut,
  Menu as MenuIcon,
  Power,
  Radio,
  RefreshCw,
  Search,
  Timer,
  TrendingUp,
  Utensils,
  XCircle,
} from 'lucide-react';
import {
  formatMoney,
  type OrderStatus,
  type OrderStreamEvent,
  type OutletOrderRecord,
  type VendorProfile,
} from '@foodcourt/shared';
import { Navbar } from '@/components/Navbar';
import { StatusPill } from '@/components/StatusPill';
import { apiClient } from '@/lib/client';
import {
  clearVendorSession,
  getVendorSession,
} from '@/lib/vendor-session';

export default function VendorOrderBookPage() {
  const router = useRouter();
  const [vendorToken, setVendorToken] = useState<string | null>(null);
  const [sessionChecked, setSessionChecked] = useState(false);

  useEffect(() => {
    const token = getVendorSession();
    if (!token) {
      router.replace('/vendor/login');
      return;
    }
    setVendorToken(token);
    setSessionChecked(true);
  }, [router]);

  if (!sessionChecked || !vendorToken) {
    return (
      <main className="flex min-h-screen items-center justify-center bg-slate-100 text-sm font-medium text-slate-500">
        Opening vendor dashboard…
      </main>
    );
  }

  return (
    <VendorDashboard
      onSignOut={async () => {
        try {
          await apiClient.logoutVendor();
        } finally {
          clearVendorSession();
          router.replace('/vendor/login');
        }
      }}
    />
  );
}

function VendorDashboard({
  onSignOut,
}: {
  onSignOut: () => void;
}) {
  const [profile, setProfile] = useState<VendorProfile | null>(null);
  const [orders, setOrders] = useState<OutletOrderRecord[]>([]);
  const [streamConnected, setStreamConnected] = useState(false);
  const [lastAlertToken, setLastAlertToken] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [orderRange, setOrderRange] = useState<'today' | '30days'>('today');

  useEffect(() => {
    apiClient
      .getVendorProfile()
      .then(({ profile: result }) => setProfile(result))
      .catch((err) =>
        setError(err instanceof Error ? err.message : 'Failed to load outlet profile'),
      );
  }, []);

  // Load order book & subscribe to live SSE stream for selected outlet
  useEffect(() => {
    const outletId = profile?.outlet.id;
    if (!outletId) return;
    let active = true;
    apiClient
      .getOutletOrderBook(outletId)
      .then((res) => {
        if (active) {
          setOrders(res.orders);
          setError(null);
        }
      })
      .catch((err) => {
        if (active) {
          setError(
            err instanceof Error ? err.message : 'Failed to load outlet order book',
          );
        }
      });

    let source: EventSource | undefined;
    apiClient.createVendorStreamToken()
      .then(({ token }) => {
        if (!active) return;
        source = new EventSource(apiClient.outletStreamUrl(outletId, token));
        source.onopen = () => setStreamConnected(true);
        source.onerror = () => setStreamConnected(false);
        source.onmessage = (evt) => {
          try {
            const event = JSON.parse(evt.data) as OrderStreamEvent;
            if (event.type === 'connected') {
              setStreamConnected(true);
              return;
            }
            if (event.type === 'order.created') {
              const incoming = event.outletOrder;
              setLastAlertToken(incoming.pickupToken);
              setOrders((prev) => prev.some((o) => o.id === incoming.id) ? prev : [incoming, ...prev]);
            } else if (event.type === 'order.updated') {
              const updated = event.outletOrder;
              setOrders((prev) => prev.map((o) => o.id === updated.id ? updated : o));
            }
          } catch {
            setError('Received an unreadable live order update');
          }
        };
      })
      .catch((err) => {
        if (active) setError(err instanceof Error ? err.message : 'Unable to start live order updates');
      });

    return () => {
      active = false;
      source?.close();
    };
  }, [profile?.outlet.id]);

  const currentOutlet = profile?.outlet;

  async function handleStatusUpdate(outletOrderId: string, status: OrderStatus) {
    setBusyId(outletOrderId);
    try {
      const { outletOrder } = await apiClient.updateOutletOrderStatus(
        outletOrderId,
        status,
      );
      setOrders((prev) =>
        prev.map((o) => (o.id === outletOrder.id ? outletOrder : o)),
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update status');
    } finally {
      setBusyId(null);
    }
  }

  async function handleToggleOpen() {
    if (!currentOutlet) return;
    const nextOpen = !currentOutlet.isOpen;
    try {
      await apiClient.toggleOutletOpen(currentOutlet.id, nextOpen);
      setProfile((prev) => prev ? {
        ...prev,
        outlet: { ...prev.outlet, isOpen: nextOpen },
      } : prev);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to toggle status');
    }
  }

  const rangeOrders = useMemo(() => {
    const now = new Date();
    const start = new Date(now);
    if (orderRange === 'today') start.setHours(0, 0, 0, 0);
    else start.setDate(start.getDate() - 29);
    return orders.filter((order) => {
      const createdAt = new Date(order.createdAt);
      return createdAt >= start && createdAt <= now;
    });
  }, [orders, orderRange]);

  const columns = useMemo(() => {
    const visibleOrders = search.trim()
      ? rangeOrders.filter((order) => {
          const query = search.trim().toLowerCase();
          return (
            order.pickupToken.toLowerCase().includes(query) ||
            order.customerName.toLowerCase().includes(query) ||
            order.items.some((item) => item.itemName.toLowerCase().includes(query))
          );
        })
      : rangeOrders;

    return {
      newOrders: visibleOrders.filter((o) => o.status === 'NEW'),
      inProgress: visibleOrders.filter(
        (o) => o.status === 'ACCEPTED' || o.status === 'PREPARING',
      ),
      ready: visibleOrders.filter((o) => o.status === 'READY_FOR_PICKUP'),
      closed: visibleOrders.filter(
        (o) => o.status === 'COMPLETED' || o.status === 'REJECTED',
      ),
    };
  }, [rangeOrders, search]);

  const activeOrders = rangeOrders.filter(
    (order) =>
      order.status === 'NEW' ||
      order.status === 'ACCEPTED' ||
      order.status === 'PREPARING',
  );
  const readyCount = rangeOrders.filter(
    (order) => order.status === 'READY_FOR_PICKUP',
  ).length;
  const todaysSales = rangeOrders
    .filter((order) => order.status !== 'REJECTED')
    .reduce((sum, order) => sum + order.subtotalCents, 0);
  const pendingOrders = rangeOrders.filter((order) => !['COMPLETED', 'REJECTED'].includes(order.status));
  const completedOrders = rangeOrders.filter((order) => order.status === 'COMPLETED');

  return (
    <div className="min-h-screen bg-slate-100">
      <Navbar />

      <div className="border-b border-slate-800 bg-[#111827] text-white">
        <div className="mx-auto max-w-[1440px] px-4 py-5 sm:px-6">
          <div className="flex flex-col gap-4 xl:flex-row xl:items-center xl:justify-between">
            <div>
              <div className="flex items-center gap-2.5">
                <ChefHat className="h-6 w-6 text-orange-400" />
                <h1 className="text-xl font-bold sm:text-2xl">
                  Kitchen
                </h1>
                <span
                  className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                    streamConnected
                      ? 'bg-emerald-500/15 text-emerald-300 ring-1 ring-emerald-400/20'
                      : 'bg-rose-500/15 text-rose-300 ring-1 ring-rose-400/20'
                  }`}
                >
                  <Radio className="h-3.5 w-3.5" />
                  {streamConnected ? 'Live' : 'Offline'}
                </span>
              </div>
              <p className="mt-1 text-xs text-slate-300">
                {currentOutlet ? `${currentOutlet.name} · ${profile?.mall.name} · Stall ${currentOutlet.stallCode}` : 'Outlet order board'}
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              <Link href="/vendor/menu" className="inline-flex items-center gap-1.5 rounded-xl border border-slate-700 px-3 py-2 text-xs font-semibold text-slate-200 hover:bg-slate-800">
                <MenuIcon className="h-3.5 w-3.5" /> Manage menu
              </Link>

              {currentOutlet && (
                <button
                  type="button"
                  onClick={handleToggleOpen}
                  className={`inline-flex items-center gap-1.5 rounded-xl px-3 py-2 text-xs font-bold transition ${
                    currentOutlet.isOpen
                      ? 'bg-emerald-600 text-white hover:bg-emerald-700'
                      : 'bg-rose-600 text-white hover:bg-rose-700'
                  }`}
                >
                  <Power className="h-3.5 w-3.5" />
                  {currentOutlet.isOpen ? 'Pause Orders' : 'Go Live'}
                </button>
              )}

              <button
                type="button"
                onClick={onSignOut}
                title={`Signed in as ${profile?.loginId ?? 'vendor'}`}
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-700 px-3 py-2 text-xs font-semibold text-slate-200 hover:bg-slate-800"
              >
                <LogOut className="h-3.5 w-3.5" />
                Sign out
              </button>

              <button
                type="button"
                onClick={() =>
                  apiClient
                    .getOutletOrderBook(currentOutlet?.id ?? '')
                    .then((res) => setOrders(res.orders))
                }
                className="inline-flex items-center gap-1.5 rounded-xl bg-slate-800 px-3 py-2 text-xs font-semibold text-slate-200 hover:bg-slate-700"
              >
                <RefreshCw className="h-3.5 w-3.5" />
                Refresh
              </button>
            </div>
          </div>
        </div>
      </div>

      <main className="mx-auto max-w-[1440px] px-4 py-5 sm:px-6">
        {error && (
          <div className="mb-4 rounded-xl border border-rose-200 bg-rose-50 p-3 text-sm text-rose-800">
            {error}
          </div>
        )}

        {lastAlertToken && (
          <div className="mb-4 flex items-center justify-between rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-sm font-semibold text-amber-900 shadow-sm">
            <span className="inline-flex items-center gap-2">
              <BellRing className="h-4 w-4 text-amber-600" />
              New order received live on Order Book: Token #{lastAlertToken}
            </span>
            <button
              type="button"
              onClick={() => setLastAlertToken(null)}
              className="text-xs font-bold text-amber-700 hover:underline"
            >
              Dismiss
            </button>
          </div>
        )}

        <div className="mb-5 grid grid-cols-2 gap-3 lg:grid-cols-4">
          <StatCard
            label="Active orders"
            value={String(activeOrders.length)}
            detail={`${columns.newOrders.length} waiting`}
            icon={<Utensils className="h-5 w-5" />}
            tone="amber"
          />
          <StatCard
            label="Ready for pickup"
            value={String(readyCount)}
            detail={readyCount === 1 ? '1 ticket ready' : `${readyCount} tickets ready`}
            icon={<Timer className="h-5 w-5" />}
            tone="emerald"
          />
          <StatCard
            label="Avg. prep time"
            value={
              activeOrders.length
                ? `${Math.round(activeOrders.reduce((sum, order) => sum + order.estimatedPrepMins, 0) / activeOrders.length)}m`
                : '0m'
            }
            detail="Across active tickets"
            icon={<Clock className="h-5 w-5" />}
            tone="sky"
          />
          <StatCard
            label="Order value"
            value={formatMoney(todaysSales)}
            detail="Paid and preparing"
            icon={<TrendingUp className="h-5 w-5" />}
            tone="violet"
          />
        </div>

        <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
          <div><h2 className="text-base font-bold text-slate-950">Order history</h2><p className="text-xs text-slate-500">Today or the previous 30 days</p></div>
          <div className="flex rounded-xl bg-white p-1 shadow-sm ring-1 ring-slate-200">
            <button type="button" onClick={() => setOrderRange('today')} className={`rounded-lg px-3 py-2 text-xs font-bold ${orderRange === 'today' ? 'bg-orange-600 text-white' : 'text-slate-600'}`}>Today</button>
            <button type="button" onClick={() => setOrderRange('30days')} className={`rounded-lg px-3 py-2 text-xs font-bold ${orderRange === '30days' ? 'bg-orange-600 text-white' : 'text-slate-600'}`}>Previous 30 days</button>
          </div>
        </div>
        <div className="mb-5 grid gap-4 lg:grid-cols-2">
          {[{ title: 'Pending orders', list: pendingOrders }, { title: 'Completed orders', list: completedOrders }].map(({ title, list }) => (
            <section key={title} className="overflow-hidden rounded-2xl border border-slate-200 bg-white">
              <header className="flex items-center justify-between gap-2 border-b border-slate-100 px-4 py-3"><h3 className="font-bold text-slate-900">{title}</h3><span className="text-right text-xs font-bold text-slate-600">{list.length} orders · {formatMoney(list.reduce((sum, order) => sum + order.subtotalCents, 0))}</span></header>
              <div className="max-h-80 divide-y divide-slate-100 overflow-auto">
                {list.length === 0 ? <p className="p-4 text-sm text-slate-500">No {title.toLowerCase()} in this period.</p> : list.map((order) => (
                  <article key={order.id} className="px-4 py-3">
                    <div className="flex justify-between gap-3"><p className="text-sm font-bold text-slate-900">#{order.pickupToken} · {order.customerName}</p><span className="text-sm font-bold">{formatMoney(order.subtotalCents)}</span></div>
                    <p className="mt-1 text-[11px] text-slate-500">Order {order.id} · {order.status === 'COMPLETED' ? '' : `${Math.max(0, order.estimatedPrepMins - Math.floor((Date.now() - new Date(order.createdAt).getTime()) / 60000))} min left`}</p>
                    <p className="mt-1 text-xs text-slate-600">{order.items.map((item) => `${item.quantity}× ${item.itemName}`).join(', ')}</p>
                    <p className="mt-1 text-[11px] text-slate-400">{new Date(order.createdAt).toLocaleString()} · {order.status.replaceAll('_', ' ')}</p>
                  </article>
                ))}
              </div>
            </section>
          ))}
        </div>

        <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="text-base font-bold text-slate-950">Order board</h2>
            <p className="text-xs text-slate-500">
              Move each ticket through the kitchen workflow
            </p>
          </div>
          <div className="relative w-full sm:w-72">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder="Search token, guest or item"
              className="w-full rounded-xl border border-slate-200 bg-white py-2.5 pl-9 pr-3 text-sm text-slate-900 shadow-sm outline-none placeholder:text-slate-400 focus:border-slate-400 focus:ring-2 focus:ring-slate-200"
            />
          </div>
        </div>

        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-4">
          <OrderColumn
            title="New Orders"
            accent="border-t-amber-500"
            orders={columns.newOrders}
            busyId={busyId}
            onUpdate={handleStatusUpdate}
          />
          <OrderColumn
            title="Accepted & Preparing"
            accent="border-t-indigo-500"
            orders={columns.inProgress}
            busyId={busyId}
            onUpdate={handleStatusUpdate}
          />
          <OrderColumn
            title="Ready for Pickup"
            accent="border-t-emerald-500"
            orders={columns.ready}
            busyId={busyId}
            onUpdate={handleStatusUpdate}
          />
          <OrderColumn
            title="Completed / Closed"
            accent="border-t-slate-400"
            orders={columns.closed}
            busyId={busyId}
            onUpdate={handleStatusUpdate}
          />
        </div>
      </main>
    </div>
  );
}

function StatCard({
  label,
  value,
  detail,
  icon,
  tone,
}: {
  label: string;
  value: string;
  detail: string;
  icon: React.ReactNode;
  tone: 'amber' | 'emerald' | 'sky' | 'violet';
}) {
  const tones = {
    amber: 'bg-amber-50 text-amber-700 ring-amber-100',
    emerald: 'bg-emerald-50 text-emerald-700 ring-emerald-100',
    sky: 'bg-sky-50 text-sky-700 ring-sky-100',
    violet: 'bg-violet-50 text-violet-700 ring-violet-100',
  };

  return (
    <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="text-[11px] font-bold uppercase tracking-[0.14em] text-slate-400">
            {label}
          </p>
          <p className="mt-1 text-2xl font-black tracking-tight text-slate-950">
            {value}
          </p>
        </div>
        <div className={`rounded-xl p-2.5 ring-1 ${tones[tone]}`}>
          {icon}
        </div>
      </div>
      <p className="mt-2 text-xs text-slate-500">{detail}</p>
    </div>
  );
}

function OrderColumn({
  title,
  accent,
  orders,
  busyId,
  onUpdate,
}: {
  title: string;
  accent: string;
  orders: OutletOrderRecord[];
  busyId: string | null;
  onUpdate: (id: string, status: OrderStatus) => void;
}) {
  return (
    <section
      className={`rounded-2xl border border-slate-200 border-t-4 bg-white p-4 shadow-sm ${accent}`}
    >
      <div className="flex items-center justify-between border-b border-slate-100 pb-3">
        <h2 className="text-sm font-bold text-slate-900">{title}</h2>
        <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-bold text-slate-700">
          {orders.length}
        </span>
      </div>

      <div className="mt-3 space-y-3">
        {orders.length === 0 ? (
          <p className="py-8 text-center text-xs text-slate-400">
            No tickets in this queue
          </p>
        ) : (
          orders.map((order) => {
            const busy = busyId === order.id;
            return (
              <div
                key={order.id}
                className="rounded-xl border border-slate-200 bg-slate-50 p-3.5"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="rounded-md bg-slate-900 px-2.5 py-0.5 font-mono text-xs font-bold text-white">
                    #{order.pickupToken}
                  </span>
                  <StatusPill status={order.status} />
                </div>

                <div className="mt-2 flex items-center justify-between text-xs text-slate-600">
                  <span className="font-semibold text-slate-900">
                    {order.customerName}
                  </span>
                  <span className="inline-flex items-center gap-1">
                    <Clock className="h-3 w-3" />
                    {order.estimatedPrepMins}m
                  </span>
                </div>

                <div className="mt-2.5 space-y-1 border-t border-slate-200 pt-2">
                  {order.items.map((item) => (
                    <div key={item.id} className="text-xs">
                      <span className="font-bold text-slate-900">
                        {item.quantity}x
                      </span>{' '}
                      <span className="text-slate-800">{item.itemName}</span>
                      {item.notes && (
                        <div className="pl-4 text-[11px] italic text-amber-700">
                          Note: {item.notes}
                        </div>
                      )}
                    </div>
                  ))}
                </div>

                <div className="mt-3 flex items-center justify-between border-t border-slate-200 pt-2.5">
                  <span className="text-xs font-bold text-slate-900">
                    {formatMoney(order.subtotalCents)}
                  </span>

                  <div className="flex flex-wrap gap-1.5">
                    {order.status === 'NEW' && (
                      <>
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => onUpdate(order.id, 'REJECTED')}
                          className="inline-flex items-center gap-1 rounded-lg border border-rose-200 bg-white px-2.5 py-1 text-[11px] font-semibold text-rose-700 hover:bg-rose-50 disabled:opacity-50"
                        >
                          <XCircle className="h-3 w-3" />
                          Reject
                        </button>
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => onUpdate(order.id, 'ACCEPTED')}
                          className="inline-flex items-center gap-1 rounded-lg bg-sky-600 px-2.5 py-1 text-[11px] font-bold text-white hover:bg-sky-700 disabled:opacity-50"
                        >
                          <Check className="h-3 w-3" />
                          Accept
                        </button>
                      </>
                    )}

                    {order.status === 'ACCEPTED' && (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => onUpdate(order.id, 'PREPARING')}
                        className="rounded-lg bg-indigo-600 px-3 py-1 text-[11px] font-bold text-white hover:bg-indigo-700 disabled:opacity-50"
                      >
                        Start Preparing
                      </button>
                    )}

                    {order.status === 'PREPARING' && (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => onUpdate(order.id, 'READY_FOR_PICKUP')}
                        className="rounded-lg bg-emerald-600 px-3 py-1 text-[11px] font-bold text-white hover:bg-emerald-700 disabled:opacity-50"
                      >
                        Mark Ready
                      </button>
                    )}

                    {order.status === 'READY_FOR_PICKUP' && (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => onUpdate(order.id, 'COMPLETED')}
                        className="rounded-lg bg-slate-900 px-3 py-1 text-[11px] font-bold text-white hover:bg-slate-800 disabled:opacity-50"
                      >
                        Handed Over
                      </button>
                    )}
                  </div>
                </div>
              </div>
            );
          })
        )}
      </div>
    </section>
  );
}
