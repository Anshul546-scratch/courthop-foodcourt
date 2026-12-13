'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { ChefHat, ReceiptText, Store, UtensilsCrossed } from 'lucide-react';

export function Navbar({ cartCount }: { cartCount?: number }) {
  const pathname = usePathname();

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
              CourtHop
            </div>
            <div className="text-xs text-slate-500">
              Mall Food Court Ordering
            </div>
          </div>
        </Link>

        <nav className="flex items-center gap-1.5 sm:gap-2">
          <Link href="/" className={linkClass(pathname === '/')}>
            <Store className="h-4 w-4" />
            <span>Explore Outlets</span>
            {typeof cartCount === 'number' && cartCount > 0 && (
              <span className="ml-0.5 rounded-full bg-white/20 px-1.5 py-0.5 text-xs font-bold">
                {cartCount}
              </span>
            )}
          </Link>

          <Link
            href="/orders"
            className={linkClass(pathname.startsWith('/orders'))}
          >
            <ReceiptText className="h-4 w-4" />
            <span>My Orders</span>
          </Link>

          <Link
            href="/vendor"
            className={linkClass(pathname.startsWith('/vendor'))}
          >
            <ChefHat className="h-4 w-4" />
            <span>Outlet Order Book</span>
          </Link>
        </nav>
      </div>
    </header>
  );
}
