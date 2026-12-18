'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { ChefHat, CircleUserRound, ReceiptText, Store, UtensilsCrossed } from 'lucide-react';
import { useEffect, useState } from 'react';
import { getCustomerSession } from '@/lib/vendor-session';

export function Navbar({ cartCount }: { cartCount?: number }) {
  const pathname = usePathname();
  const [customerSignedIn, setCustomerSignedIn] = useState(false);

  useEffect(() => setCustomerSignedIn(Boolean(getCustomerSession())), []);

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
              <Link href={customerSignedIn ? '/customer/profile' : '/customer/login'} className={linkClass(pathname.startsWith('/customer'))}><CircleUserRound className="h-4 w-4" /><span>{customerSignedIn ? 'Profile' : 'Login'}</span></Link>
            </>
          )}
        </nav>
      </div>
    </header>
  );
}
