'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { Bell, ChefHat, CircleUserRound, ReceiptText, Store, UtensilsCrossed } from 'lucide-react';
import { useEffect, useState } from 'react';
import { getCustomerSession } from '@/lib/vendor-session';
import { apiClient } from '@/lib/client';
import type { OrderStreamEvent, OrderStatus } from '@foodcourt/shared';

export function Navbar({ cartCount }: { cartCount?: number }) {
  const pathname = usePathname();
  const [customerSignedIn, setCustomerSignedIn] = useState(false);
  const [latestOrderUpdate, setLatestOrderUpdate] = useState<string | null>(null);
  const [notificationPermission, setNotificationPermission] = useState<NotificationPermission | 'unsupported'>('default');

  useEffect(() => {
    setCustomerSignedIn(Boolean(getCustomerSession()));
    setNotificationPermission(typeof window !== 'undefined' && 'Notification' in window
      ? Notification.permission
      : 'unsupported');
  }, [pathname]);

  useEffect(() => {
    if (!customerSignedIn) return;
    let active = true;
    const sources: EventSource[] = [];
    apiClient.listCustomerOrders().then(async ({ orders }) => {
      if (!active) return;
      const activeOrders = orders.flatMap((order) => order.outletOrders)
        .filter((order) => !(['COMPLETED', 'REJECTED'] as OrderStatus[]).includes(order.status));
      const ordersById = new Map<string, typeof activeOrders>();
      for (const order of activeOrders) {
        ordersById.set(order.parentOrderId, [...(ordersById.get(order.parentOrderId) ?? []), order]);
      }
      const tokens = await Promise.all([...ordersById.keys()].map(async (orderId) => ({
        orderId,
        token: (await apiClient.createOrderStreamToken(orderId)).token,
      })));
      if (!active) return;
      for (const entry of tokens) {
        const source = new EventSource(apiClient.orderStreamUrl(entry.orderId, entry.token));
        sources.push(source);
        source.onmessage = (message) => {
          try {
            const event = JSON.parse(message.data) as OrderStreamEvent;
            if (event.type !== 'order.updated' ||
                !ordersById.get(entry.orderId)?.some((order) => order.id === event.outletOrder.id)) return;
            const update = `${event.outletOrder.outletName}: ${event.outletOrder.status.replaceAll('_', ' ')}`;
            setLatestOrderUpdate(update);
            if ('Notification' in window && Notification.permission === 'granted') {
              new Notification('ShopHop order update', { body: update });
            }
          } catch {
            setLatestOrderUpdate('An order status changed. Open My Orders for details.');
          }
        };
      }
    }).catch(() => {
      if (active) setLatestOrderUpdate('Live order notifications are unavailable. Check My Orders for the latest status.');
    });
    return () => {
      active = false;
      sources.forEach((source) => source.close());
    };
  }, [customerSignedIn, pathname]);

  async function enableNotifications() {
    if (!('Notification' in window)) {
      setNotificationPermission('unsupported');
      return;
    }
    setNotificationPermission(await Notification.requestPermission());
  }

  const linkClass = (active: boolean) =>
    `inline-flex items-center gap-2 rounded-lg px-3.5 py-2 text-sm font-medium transition ${
      active
        ? 'bg-orange-600 text-white shadow-sm'
        : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
    }`;

  return (
    <header className="sticky top-0 z-30 border-b border-slate-200 bg-white/95 backdrop-blur">
      <div className="mx-auto flex max-w-7xl items-center justify-between px-4 py-3 sm:px-6">
        <Link href="/" className="flex items-center gap-2.5">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-gradient-to-br from-orange-500 to-rose-600 text-white shadow-sm">
            <UtensilsCrossed className="h-5 w-5" />
          </div>
          <div>
            <div className="text-base font-bold tracking-tight text-slate-900">
              ShopHop
            </div>
            <div className="text-xs text-slate-500">
              Mall Food Court Ordering
            </div>
          </div>
        </Link>

        <nav className="flex items-center gap-1.5 sm:gap-2">
          {pathname.startsWith('/vendor') ? (
            <>
              <Link href="/order" className={linkClass(false)}><Store className="h-4 w-4" /><span>Place your order</span></Link>
              <Link href="/vendor" className={linkClass(pathname === '/vendor')}><ReceiptText className="h-4 w-4" /><span>Order dashboard</span></Link>
              <Link href="/vendor/menu" className={linkClass(pathname === '/vendor/menu')}><ChefHat className="h-4 w-4" /><span>Item details</span></Link>
              <Link href="/vendor/reports" className={linkClass(pathname === '/vendor/reports')}><span>Reports</span></Link>
              <Link href="/vendor/profile" className={linkClass(pathname === '/vendor/profile')}><CircleUserRound className="h-4 w-4" /><span>Profile</span></Link>
            </>
          ) : (
            <>
              <Link href="/order" className={linkClass(pathname === '/order')}>
                <Store className="h-4 w-4" />
                <span>Place your order</span>
                {typeof cartCount === 'number' && cartCount > 0 && <span className="ml-0.5 rounded-full bg-white/20 px-1.5 py-0.5 text-xs font-bold">{cartCount}</span>}
              </Link>
              <Link href="/orders" className={linkClass(pathname.startsWith('/orders'))}><ReceiptText className="h-4 w-4" /><span>My Orders</span></Link>
              {customerSignedIn && <button type="button" onClick={enableNotifications} title={notificationPermission === 'granted' ? 'Browser notifications enabled' : 'Enable order notifications'} aria-label="Enable order notifications" className={linkClass(false)}><Bell className="h-4 w-4" />{notificationPermission !== 'granted' && <span>Notify</span>}</button>}
              <Link href={customerSignedIn ? '/customer/profile' : '/customer/login'} className={linkClass(pathname.startsWith('/customer'))}><CircleUserRound className="h-4 w-4" /><span>{customerSignedIn ? 'Profile' : 'Login'}</span></Link>
            </>
          )}
        </nav>
      </div>
      {latestOrderUpdate && <div role="status" aria-live="polite" className="border-t border-orange-200 bg-orange-50 px-4 py-2 text-center text-xs font-semibold text-orange-900">{latestOrderUpdate}</div>}
    </header>
  );
}
