'use client';

import { useEffect, useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import {
  Clock,
  CreditCard,
  Filter,
  MapPin,
  Minus,
  Plus,
  Search,
  ShoppingBag,
  Smartphone,
  Sparkles,
  Star,
  Store,
  Wallet,
  X,
} from 'lucide-react';
import {
  formatMoney,
  summarizeCart,
  type CartItem,
  type CheckoutResponse,
  type DietaryType,
  type ExploreResponse,
  type Mall,
  type MenuItem,
  type Outlet,
  type PaymentMethod,
} from '@foodcourt/shared';
import { apiClient } from '@/lib/client';
import { getCustomerSession } from '@/lib/vendor-session';
import { DietaryBadge } from './DietaryBadge';
import { Navbar } from './Navbar';

type ViewMode = 'outlets' | 'dishes';

const DIETARY_OPTIONS: Array<{ value: DietaryType; label: string }> = [
  { value: 'VEG', label: 'Veg' },
  { value: 'NON_VEG', label: 'Non-Veg' },
  { value: 'VEGAN', label: 'Vegan' },
];

export function CustomerExplorer() {
  const router = useRouter();
  const [malls, setMalls] = useState<Mall[]>([]);
  const [nearbyMalls, setNearbyMalls] = useState<Mall[] | null>(null);
  const [pincode, setPincode] = useState('');
  const [locationError, setLocationError] = useState<string | null>(null);
  const [selectedMallId, setSelectedMallId] = useState<string>('mall-orion');
  const [explore, setExplore] = useState<ExploreResponse | null>(null);
  const [allOutletsForMall, setAllOutletsForMall] = useState<Outlet[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);

  // Filters
  const [search, setSearch] = useState('');
  const [selectedCuisines, setSelectedCuisines] = useState<string[]>([]);
  const [selectedOutlets, setSelectedOutlets] = useState<string[]>([]);
  const [selectedDietary, setSelectedDietary] = useState<DietaryType[]>([]);
  const [maxPrepMins, setMaxPrepMins] = useState<number | undefined>(undefined);
  const [maxPriceCents, setMaxPriceCents] = useState<number | undefined>(undefined);
  const [openOnly, setOpenOnly] = useState<boolean>(false);
  const [viewMode, setViewMode] = useState<ViewMode>('outlets');

  // Multi-outlet Cart
  const [cart, setCart] = useState<CartItem[]>([]);
  const [customerName, setCustomerName] = useState('');
  const [verifiedContact, setVerifiedContact] = useState('');
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('UPI');
  const [checkoutBusy, setCheckoutBusy] = useState(false);
  const [checkoutError, setCheckoutError] = useState<string | null>(null);

  // Payment Modal
  const [pendingCheckout, setPendingCheckout] = useState<CheckoutResponse | null>(null);
  const [paymentBusy, setPaymentBusy] = useState(false);
  const [paymentFeedback, setPaymentFeedback] = useState<string | null>(null);

  const cartSummary = useMemo(() => summarizeCart(cart), [cart]);

  useEffect(() => {
    const saved = sessionStorage.getItem('shophop_checkout_draft');
    if (!saved) return;
    try {
      const draft = JSON.parse(saved) as { mallId: string; cart: CartItem[]; customerName: string };
      if (typeof draft.mallId !== 'string' || !Array.isArray(draft.cart) || typeof draft.customerName !== 'string') {
        throw new Error('Invalid checkout draft');
      }
      setSelectedMallId(draft.mallId);
      setCart(draft.cart);
      setCustomerName(draft.customerName);
      sessionStorage.removeItem('shophop_checkout_draft');
    } catch {
      setCheckoutError('Could not restore your previous cart. Please add the items again.');
      sessionStorage.removeItem('shophop_checkout_draft');
    }
  }, []);

  // Load malls once
  useEffect(() => {
    apiClient
      .listMalls()
      .then((res) => {
        setMalls(res.malls);
        if (res.malls.length > 0) {
          setSelectedMallId((prev) =>
            res.malls.some((m) => m.id === prev) ? prev : res.malls[0].id,
          );
        }
      })
      .catch((err) => {
        setError(err instanceof Error ? err.message : 'Failed to load malls');
      });
  }, []);

  useEffect(() => {
    if (!getCustomerSession()) return;
    apiClient.getCustomer()
      .then(({ customer }) => setVerifiedContact(customer.email ?? customer.phone ?? 'Verified account'))
      .catch(() => setVerifiedContact(''));
  }, []);

  // Load unfiltered outlets for outlet filter chip list when mall changes
  useEffect(() => {
    if (!selectedMallId) return;
    apiClient
      .exploreMall({
        mallId: selectedMallId,
        cuisines: [],
        outletIds: [],
        dietary: [],
      })
      .then((res) => {
        setAllOutletsForMall(res.outlets);
      })
      .catch(() => {});
  }, [selectedMallId]);

  // Load filtered explore data
  useEffect(() => {
    if (!selectedMallId) return;
    let active = true;
    setLoading(true);
    const timer = setTimeout(() => {
      apiClient
        .exploreMall({
          mallId: selectedMallId,
          search: search || undefined,
          cuisines: selectedCuisines,
          outletIds: selectedOutlets,
          dietary: selectedDietary,
          maxPrepMins,
          maxPriceCents,
          openOnly,
        })
        .then((res) => {
          if (!active) return;
          setExplore(res);
          setError(null);
        })
        .catch((err) => {
          if (!active) return;
          setError(err instanceof Error ? err.message : 'Failed to load food court data');
        })
        .finally(() => {
          if (active) setLoading(false);
        });
    }, 120);

    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [
    selectedMallId,
    search,
    selectedCuisines,
    selectedOutlets,
    selectedDietary,
    maxPrepMins,
    maxPriceCents,
    openOnly,
  ]);

  function handleMallChange(mallId: string) {
    setSelectedMallId(mallId);
    setSelectedCuisines([]);
    setSelectedOutlets([]);
    setSelectedDietary([]);
    setSearch('');
    setCart([]);
  }

  async function findFoodCourts(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setLocationError(null);
    try {
      const { foodCourts } = await apiClient.listFoodCourtsByPincode(pincode.trim());
      setNearbyMalls(foodCourts);
      if (foodCourts[0]) handleMallChange(foodCourts[0].id);
      else setLocationError('No food courts are listed for this pincode yet.');
    } catch (err) {
      setLocationError(err instanceof Error ? err.message : 'Unable to find food courts');
    }
  }

  function findNearestFoodCourts() {
    setLocationError(null);
    if (!navigator.geolocation) {
      setLocationError('Location services are unavailable. Search by pincode instead.');
      return;
    }
    navigator.geolocation.getCurrentPosition(
      async ({ coords }) => {
        try {
          const { foodCourts } = await apiClient.listNearbyFoodCourts(coords.latitude, coords.longitude);
          setNearbyMalls(foodCourts);
          if (foodCourts[0]) handleMallChange(foodCourts[0].id);
          else setLocationError('No food courts have map locations yet. Search by pincode instead.');
        } catch (err) {
          setLocationError(err instanceof Error ? err.message : 'Unable to find nearby food courts');
        }
      },
      () => setLocationError('Location access was denied or unavailable. Search by pincode instead.'),
      { enableHighAccuracy: true, timeout: 10000 },
    );
  }

  function toggleString(list: string[], value: string, setter: (v: string[]) => void) {
    setter(
      list.includes(value) ? list.filter((x) => x !== value) : [...list, value],
    );
  }

  function toggleDietary(value: DietaryType) {
    setSelectedDietary((prev) =>
      prev.includes(value) ? prev.filter((x) => x !== value) : [...prev, value],
    );
  }

  function clearFilters() {
    setSearch('');
    setSelectedCuisines([]);
    setSelectedOutlets([]);
    setSelectedDietary([]);
    setMaxPrepMins(undefined);
    setMaxPriceCents(undefined);
    setOpenOnly(false);
  }

  const activeFilterCount =
    selectedCuisines.length +
    selectedOutlets.length +
    selectedDietary.length +
    (maxPrepMins ? 1 : 0) +
    (maxPriceCents ? 1 : 0) +
    (openOnly ? 1 : 0) +
    (search.trim() ? 1 : 0);

  function getItemQuantity(menuItemId: string): number {
    return cart.find((c) => c.menuItem.id === menuItemId)?.quantity ?? 0;
  }

  function addToCart(
    item: MenuItem,
    outlet: Pick<Outlet, 'id' | 'mallId' | 'name' | 'stallCode' | 'avgPrepMins' | 'emoji'>,
  ) {
    setCheckoutError(null);
    setCart((prev) => {
      const idx = prev.findIndex((c) => c.menuItem.id === item.id);
      if (idx !== -1) {
        const next = [...prev];
        next[idx] = { ...next[idx], quantity: next[idx].quantity + 1 };
        return next;
      }
      return [...prev, { menuItem: item, outlet, quantity: 1 }];
    });
  }

  function updateQuantity(menuItemId: string, delta: number) {
    setCart((prev) =>
      prev
        .map((c) =>
          c.menuItem.id === menuItemId ? { ...c, quantity: c.quantity + delta } : c,
        )
        .filter((c) => c.quantity > 0),
    );
  }

  function updateNotes(menuItemId: string, notes: string) {
    setCart((prev) =>
      prev.map((c) => (c.menuItem.id === menuItemId ? { ...c, notes } : c)),
    );
  }

  async function handleCheckout() {
    if (cart.length === 0) return;
    if (!customerName.trim()) {
      setCheckoutError('Enter your name for order pickup.');
      return;
    }
    if (!getCustomerSession()) {
      try {
        sessionStorage.setItem('shophop_checkout_draft', JSON.stringify({
          mallId: selectedMallId, cart, customerName,
        }));
      } catch {
        setCheckoutError('Unable to save your cart for sign-in. Please check browser storage settings.');
        return;
      }
      router.push('/customer/login?next=%2Forder');
      return;
    }
    setCheckoutError(null);
    setCheckoutBusy(true);
    try {
      const response = await apiClient.checkout({
        mallId: selectedMallId,
        customerName,
        paymentMethod,
        items: cart.map((c) => ({
          menuItemId: c.menuItem.id,
          quantity: c.quantity,
          notes: c.notes,
        })),
      });
      setPaymentFeedback(null);
      setPendingCheckout(response);
    } catch (err) {
      setCheckoutError(err instanceof Error ? err.message : 'Checkout failed');
    } finally {
      setCheckoutBusy(false);
    }
  }

  async function handleConfirmPayment(outcome: 'SUCCESS' | 'FAILED') {
    if (!pendingCheckout) return;
    setPaymentBusy(true);
    setPaymentFeedback(null);
    try {
      const { order } = await apiClient.confirmPayment({
        paymentId: pendingCheckout.paymentIntent.paymentId,
        outcome,
        method: paymentMethod,
      });

      if (outcome === 'FAILED') {
        setPaymentFeedback(
          'Payment declined in sandbox. No orders were sent to outlet order books. You can retry or switch payment method.',
        );
        return;
      }

      // Persist order ID locally for quick access in My Orders
      try {
        const stored = JSON.parse(
          localStorage.getItem('courthop_recent_orders') ?? '[]',
        ) as string[];
        const next = [order.id, ...stored.filter((id) => id !== order.id)].slice(0, 15);
        localStorage.setItem('courthop_recent_orders', JSON.stringify(next));
      } catch {
        // Ignore storage errors
      }

      setCart([]);
      setPendingCheckout(null);
      router.push(`/orders/${order.id}`);
    } catch (err) {
      setPaymentFeedback(
        err instanceof Error ? err.message : 'Payment confirmation failed',
      );
    } finally {
      setPaymentBusy(false);
    }
  }

  const outletLookup = useMemo(() => {
    const map = new Map<string, Outlet>();
    for (const o of allOutletsForMall) map.set(o.id, o);
    if (explore) {
      for (const o of explore.outlets) map.set(o.id, o);
    }
    return map;
  }, [allOutletsForMall, explore]);

  return (
    <div className="min-h-screen bg-slate-50">
      <Navbar cartCount={cartSummary.itemCount} />

      {/* Mall Selector Hero */}
      <section className="border-b border-slate-200 bg-gradient-to-r from-slate-900 via-slate-800 to-orange-950 text-white">
        <div className="mx-auto max-w-7xl px-4 py-6 sm:px-6">
          <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
            <div>
              <div className="inline-flex items-center gap-1.5 rounded-full bg-orange-500/20 px-3 py-1 text-xs font-semibold text-orange-200 ring-1 ring-orange-400/30">
                <Sparkles className="h-3.5 w-3.5" />
                Multi-Outlet Food Court Ordering
              </div>
              <h1 className="mt-2 text-2xl font-bold tracking-tight sm:text-3xl">
                {explore?.mall.name ?? 'Select a Mall Food Court'}
              </h1>
              {explore?.mall && (
                <div className="mt-1.5 flex flex-wrap items-center gap-4 text-sm text-slate-300">
                  <span className="inline-flex items-center gap-1.5">
                    <MapPin className="h-4 w-4 text-orange-400" />
                    {explore.mall.city} · {explore.mall.floorSummary}
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <Clock className="h-4 w-4 text-orange-400" />
                    {explore.mall.openHours}
                  </span>
                </div>
              )}
            </div>

            <div className="flex flex-col items-start gap-2 lg:items-end">
              <form onSubmit={findFoodCourts} className="flex gap-2">
                <label className="sr-only" htmlFor="food-court-pincode">Find food courts by pincode</label>
                <input id="food-court-pincode" inputMode="numeric" value={pincode} onChange={(event) => setPincode(event.target.value)} placeholder="Enter pincode" className="w-36 rounded-xl border border-white/20 bg-white/10 px-3 py-2.5 text-sm text-white placeholder:text-slate-300 outline-none focus:border-orange-400" required />
                <button type="submit" className="inline-flex items-center gap-1.5 rounded-xl bg-orange-500 px-3 py-2.5 text-xs font-bold text-white hover:bg-orange-400"><MapPin className="h-4 w-4" /> Find by pincode</button>
                {nearbyMalls && <button type="button" onClick={() => { setNearbyMalls(null); setLocationError(null); }} className="rounded-xl bg-white/10 px-3 py-2.5 text-xs font-bold text-white">All</button>}
              </form>
              <button type="button" onClick={findNearestFoodCourts} className="inline-flex items-center gap-1.5 rounded-xl border border-white/20 px-3 py-2 text-xs font-bold text-white hover:bg-white/10"><MapPin className="h-4 w-4" /> Use my location</button>
              {locationError && <p role="status" className="text-xs text-orange-200">{locationError}</p>}
              <div className="flex flex-wrap gap-2">
              {(nearbyMalls ?? malls).map((mall) => {
                const active = mall.id === selectedMallId;
                return (
                  <button
                    key={mall.id}
                    type="button"
                    onClick={() => handleMallChange(mall.id)}
                    className={`rounded-xl px-4 py-2.5 text-left transition ${
                      active
                        ? 'bg-orange-500 text-white shadow-lg shadow-orange-950/40'
                        : 'bg-white/10 text-slate-200 hover:bg-white/20'
                    }`}
                  >
                    <div className="text-sm font-semibold">{mall.name}</div>
                    <div className="text-xs opacity-80">{mall.city}{typeof mall.distanceKm === 'number' ? ` · ${mall.distanceKm} km` : ''}</div>
                  </button>
                );
              })}
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Main Content + Cart Sidebar */}
      <main className="mx-auto max-w-7xl px-4 py-6 sm:px-6">
        {error && (
          <div className="mb-4 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800">
            {error} — Ensure the backend API is running on{' '}
            <code className="font-mono">http://localhost:4000</code>.
          </div>
        )}

        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          {/* Left + Center: Filters & Explorer */}
          <div className="space-y-5 lg:col-span-8">
            {/* Multi-Filter Control Card */}
            <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-5">
              <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
                <div className="relative flex-1">
                  <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                  <input
                    type="text"
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    placeholder="Search dishes, cuisines, or stalls (e.g. Biryani, Ramen, Burrata)..."
                    className="w-full rounded-xl border border-slate-200 bg-slate-50 py-2.5 pl-10 pr-4 text-sm text-slate-900 placeholder:text-slate-400 focus:border-orange-500 focus:bg-white focus:outline-none focus:ring-2 focus:ring-orange-500/20"
                  />
                </div>

                <div className="flex items-center gap-2">
                  <div className="inline-flex rounded-xl border border-slate-200 bg-slate-100 p-1">
                    <button
                      type="button"
                      onClick={() => setViewMode('outlets')}
                      className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                        viewMode === 'outlets'
                          ? 'bg-white text-slate-900 shadow-sm'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      By Outlets
                    </button>
                    <button
                      type="button"
                      onClick={() => setViewMode('dishes')}
                      className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                        viewMode === 'dishes'
                          ? 'bg-white text-slate-900 shadow-sm'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      All Dishes
                    </button>
                  </div>

                  {activeFilterCount > 0 && (
                    <button
                      type="button"
                      onClick={clearFilters}
                      className="inline-flex items-center gap-1 rounded-xl border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-100"
                    >
                      <X className="h-3.5 w-3.5" />
                      Clear ({activeFilterCount})
                    </button>
                  )}
                </div>
              </div>

              {/* Filter Groups */}
              <div className="mt-4 space-y-3 border-t border-slate-100 pt-4">
                {/* Cuisines */}
                <div>
                  <div className="mb-1.5 flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-slate-500">
                    <Filter className="h-3.5 w-3.5" />
                    Cuisines
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {(explore?.availableCuisines ?? []).map((cuisine) => {
                      const active = selectedCuisines.includes(cuisine);
                      return (
                        <button
                          key={cuisine}
                          type="button"
                          onClick={() =>
                            toggleString(selectedCuisines, cuisine, setSelectedCuisines)
                          }
                          className={`rounded-full border px-3 py-1 text-xs font-medium transition ${
                            active
                              ? 'border-orange-600 bg-orange-600 text-white'
                              : 'border-slate-200 bg-white text-slate-700 hover:border-orange-300 hover:bg-orange-50'
                          }`}
                        >
                          {cuisine}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Outlets */}
                <div>
                  <div className="mb-1.5 flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-slate-500">
                    <Store className="h-3.5 w-3.5" />
                    Outlets in Food Court
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {allOutletsForMall.map((outlet) => {
                      const active = selectedOutlets.includes(outlet.id);
                      return (
                        <button
                          key={outlet.id}
                          type="button"
                          onClick={() =>
                            toggleString(selectedOutlets, outlet.id, setSelectedOutlets)
                          }
                          className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-medium transition ${
                            active
                              ? 'border-slate-900 bg-slate-900 text-white'
                              : 'border-slate-200 bg-white text-slate-700 hover:border-slate-400'
                          }`}
                        >
                          <span>{outlet.emoji}</span>
                          <span>{outlet.name}</span>
                          <span className="opacity-65">({outlet.stallCode})</span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Dietary, Prep Time, Price & Open Now */}
                <div className="flex flex-wrap items-center gap-2 pt-1">
                  {DIETARY_OPTIONS.map((opt) => {
                    const active = selectedDietary.includes(opt.value);
                    return (
                      <button
                        key={opt.value}
                        type="button"
                        onClick={() => toggleDietary(opt.value)}
                        className={`rounded-lg border px-2.5 py-1.5 text-xs font-semibold transition ${
                          active
                            ? 'border-emerald-600 bg-emerald-50 text-emerald-800'
                            : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                        }`}
                      >
                        {opt.label}
                      </button>
                    );
                  })}

                  <select
                    aria-label="Max preparation time"
                    value={maxPrepMins ?? ''}
                    onChange={(e) =>
                      setMaxPrepMins(e.target.value ? Number(e.target.value) : undefined)
                    }
                    className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-700 focus:border-orange-500 focus:outline-none"
                  >
                    <option value="">Any Prep Time</option>
                    <option value="8">Fast (≤ 8 mins)</option>
                    <option value="12">Standard (≤ 12 mins)</option>
                  </select>

                  <select
                    aria-label="Maximum dish price"
                    value={maxPriceCents ?? ''}
                    onChange={(e) =>
                      setMaxPriceCents(
                        e.target.value ? Number(e.target.value) : undefined,
                      )
                    }
                    className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-700 focus:border-orange-500 focus:outline-none"
                  >
                    <option value="">Any Price</option>
                    <option value="20000">Under ₹200</option>
                    <option value="30000">Under ₹300</option>
                  </select>

                  <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-700">
                    <input
                      type="checkbox"
                      checked={openOnly}
                      onChange={(e) => setOpenOnly(e.target.checked)}
                      className="rounded border-slate-300 text-orange-600 focus:ring-orange-500"
                    />
                    Open Outlets Only
                  </label>
                </div>
              </div>
            </div>

            {/* Results Summary */}
            <div className="flex items-center justify-between text-sm text-slate-600">
              <span>
                Showing{' '}
                <strong className="text-slate-900">
                  {explore?.outlets.length ?? 0} outlets
                </strong>{' '}
                and{' '}
                <strong className="text-slate-900">
                  {explore?.items.length ?? 0} dishes
                </strong>
              </span>
              {loading && <span className="text-xs text-orange-600">Updating...</span>}
            </div>

            {/* Empty State */}
            {!loading && explore && explore.items.length === 0 && (
              <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-10 text-center">
                <p className="text-base font-semibold text-slate-800">
                  No dishes or outlets match those filters
                </p>
                <p className="mt-1 text-sm text-slate-500">
                  Try widening your dietary, cuisine, or price filters.
                </p>
                <button
                  type="button"
                  onClick={clearFilters}
                  className="mt-4 rounded-xl bg-orange-600 px-4 py-2 text-sm font-semibold text-white hover:bg-orange-700"
                >
                  Reset All Filters
                </button>
              </div>
            )}

            {/* View: By Outlets */}
            {viewMode === 'outlets' &&
              explore?.outlets.map((outlet) => {
                const outletItems = explore.items.filter(
                  (i) => i.outletId === outlet.id,
                );
                return (
                  <section
                    key={outlet.id}
                    className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm"
                  >
                    <div
                      className="flex flex-col gap-3 border-b border-slate-100 p-4 sm:flex-row sm:items-center sm:justify-between sm:p-5"
                      style={{
                        borderLeftWidth: '6px',
                        borderLeftColor: outlet.bannerColor,
                      }}
                    >
                      <div className="flex items-start gap-3.5">
                        <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-slate-100 text-2xl">
                          {outlet.emoji}
                        </div>
                        <div>
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="rounded-md bg-slate-900 px-2 py-0.5 text-xs font-bold text-white">
                              {outlet.stallCode}
                            </span>
                            <h2 className="text-lg font-bold text-slate-900">
                              {outlet.name}
                            </h2>
                            {!outlet.isOpen && (
                              <span className="rounded-full bg-rose-100 px-2 py-0.5 text-xs font-semibold text-rose-700">
                                Closed
                              </span>
                            )}
                          </div>
                          <p className="mt-0.5 text-sm text-slate-600">
                            {outlet.tagline}
                          </p>
                          <div className="mt-2 flex flex-wrap items-center gap-2 text-xs text-slate-500">
                            <span className="inline-flex items-center gap-1 font-semibold text-amber-600">
                              <Star className="h-3.5 w-3.5 fill-amber-500 text-amber-500" />
                              {outlet.rating} ({outlet.reviewCount})
                            </span>
                            <span>·</span>
                            <span>~{outlet.avgPrepMins} mins prep</span>
                            <span>·</span>
                            <span>{outlet.cuisines.join(', ')}</span>
                          </div>
                        </div>
                      </div>
                    </div>

                    <div className="divide-y divide-slate-100">
                      {outletItems.map((item) => {
                        const qty = getItemQuantity(item.id);
                        return (
                          <div
                            key={item.id}
                            className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between"
                          >
                            <div className="space-y-1">
                              <div className="flex flex-wrap items-center gap-2">
                                <DietaryBadge type={item.dietaryType} />
                                {item.isBestseller && (
                                  <span className="rounded-md bg-amber-100 px-2 py-0.5 text-[11px] font-bold text-amber-800">
                                    Bestseller
                                  </span>
                                )}
                                <span className="text-xs text-slate-400">
                                  {item.cuisine} · {item.prepMins} mins
                                </span>
                              </div>
                              <h3 className="text-sm font-bold text-slate-900 sm:text-base">
                                {item.name}
                              </h3>
                              {item.imageUrl && <img src={item.imageUrl} alt={item.name} loading="lazy" className="mt-2 h-28 w-full rounded-lg object-cover sm:max-w-xs" />}
                              <p className="text-xs text-slate-500 sm:text-sm">
                                {item.description}
                              </p>
                            </div>

                            <div className="flex items-center justify-between gap-4 sm:justify-end">
                              <span className="text-base font-bold text-slate-900">
                                {formatMoney(item.priceCents, explore.mall.currency)}
                              </span>

                              {!item.isAvailable ? (
                                <span className="text-xs font-bold text-rose-700">Out of stock</span>
                              ) : qty === 0 ? (
                                <button
                                  type="button"
                                  disabled={!outlet.isOpen}
                                  onClick={() => addToCart(item, outlet)}
                                  className="inline-flex items-center gap-1.5 rounded-xl bg-orange-50 px-3.5 py-2 text-xs font-bold text-orange-700 ring-1 ring-orange-200 transition hover:bg-orange-600 hover:text-white disabled:cursor-not-allowed disabled:opacity-40"
                                >
                                  <Plus className="h-3.5 w-3.5" />
                                  Add
                                </button>
                              ) : (
                                <div className="inline-flex items-center gap-2 rounded-xl bg-orange-600 px-2 py-1 text-white">
                                  <button
                                    type="button"
                                    aria-label={`Decrease ${item.name}`}
                                    onClick={() => updateQuantity(item.id, -1)}
                                    className="rounded-lg p-1 hover:bg-orange-700"
                                  >
                                    <Minus className="h-3.5 w-3.5" />
                                  </button>
                                  <span className="min-w-4 text-center text-xs font-bold">
                                    {qty}
                                  </span>
                                  <button
                                    type="button"
                                    aria-label={`Increase ${item.name}`}
                                    onClick={() => updateQuantity(item.id, 1)}
                                    className="rounded-lg p-1 hover:bg-orange-700"
                                  >
                                    <Plus className="h-3.5 w-3.5" />
                                  </button>
                                </div>
                              )}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </section>
                );
              })}

            {/* View: All Dishes Grid */}
            {viewMode === 'dishes' && explore && (
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                {explore.items.map((item) => {
                  const outlet = outletLookup.get(item.outletId);
                  if (!outlet) return null;
                  const qty = getItemQuantity(item.id);
                  return (
                    <div
                      key={item.id}
                      className="flex flex-col justify-between rounded-2xl border border-slate-200 bg-white p-4 shadow-sm"
                    >
                      <div>
                        <div className="flex items-center justify-between gap-2">
                          <span className="inline-flex items-center gap-1 rounded-md bg-slate-100 px-2 py-0.5 text-xs font-semibold text-slate-700">
                            {outlet.emoji} {outlet.stallCode} · {outlet.name}
                          </span>
                          <DietaryBadge type={item.dietaryType} />
                        </div>
                        <h3 className="mt-2.5 text-base font-bold text-slate-900">
                          {item.name}
                        </h3>
                        {item.imageUrl && <img src={item.imageUrl} alt={item.name} loading="lazy" className="mt-2 h-36 w-full rounded-lg object-cover" />}
                        <p className="mt-1 text-xs text-slate-500">
                          {item.description}
                        </p>
                      </div>

                      <div className="mt-4 flex items-center justify-between border-t border-slate-100 pt-3">
                        <div>
                          <div className="text-base font-bold text-slate-900">
                            {formatMoney(item.priceCents, explore.mall.currency)}
                          </div>
                          <div className="text-[11px] text-slate-400">
                            {item.cuisine} · {item.prepMins} mins
                          </div>
                        </div>

                        {!item.isAvailable ? (
                          <span className="text-xs font-bold text-rose-700">Out of stock</span>
                        ) : qty === 0 ? (
                          <button
                            type="button"
                            disabled={!outlet.isOpen}
                            onClick={() => addToCart(item, outlet)}
                            className="inline-flex items-center gap-1.5 rounded-xl bg-orange-600 px-3.5 py-2 text-xs font-bold text-white hover:bg-orange-700 disabled:opacity-40"
                          >
                            <Plus className="h-3.5 w-3.5" />
                            Add
                          </button>
                        ) : (
                          <div className="inline-flex items-center gap-2 rounded-xl bg-orange-600 px-2 py-1 text-white">
                            <button
                              type="button"
                              onClick={() => updateQuantity(item.id, -1)}
                              className="rounded-lg p-1 hover:bg-orange-700"
                            >
                              <Minus className="h-3.5 w-3.5" />
                            </button>
                            <span className="min-w-4 text-center text-xs font-bold">
                              {qty}
                            </span>
                            <button
                              type="button"
                              onClick={() => updateQuantity(item.id, 1)}
                              className="rounded-lg p-1 hover:bg-orange-700"
                            >
                              <Plus className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Right Sidebar: Multi-Outlet Cart & Checkout */}
          <aside className="lg:col-span-4">
            <div className="sticky top-20 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
              <div className="flex items-center justify-between border-b border-slate-100 pb-3">
                <div className="flex items-center gap-2">
                  <ShoppingBag className="h-5 w-5 text-orange-600" />
                  <h2 className="text-base font-bold text-slate-900">
                    Food Court Tray
                  </h2>
                </div>
                {cartSummary.outletCount > 0 && (
                  <span className="rounded-full bg-orange-100 px-2.5 py-0.5 text-xs font-bold text-orange-800">
                    {cartSummary.outletCount}{' '}
                    {cartSummary.outletCount === 1 ? 'Outlet' : 'Outlets'}
                  </span>
                )}
              </div>

              {cartSummary.groups.length === 0 ? (
                <div className="py-10 text-center">
                  <p className="text-sm font-medium text-slate-600">
                    Your tray is empty
                  </p>
                  <p className="mt-1 text-xs text-slate-400">
                    Add items from one or multiple outlets — pay once and we split
                    each order straight to the outlet&apos;s order book.
                  </p>
                </div>
              ) : (
                <div className="mt-4 space-y-4">
                  {/* Grouped by Outlet */}
                  <div className="max-h-80 space-y-3 overflow-y-auto pr-1">
                    {cartSummary.groups.map((group) => (
                      <div
                        key={group.outletId}
                        className="rounded-xl border border-slate-200 bg-slate-50 p-3"
                      >
                        <div className="flex items-center justify-between text-xs font-bold text-slate-800">
                          <span>
                            {group.emoji} {group.outletName} ({group.stallCode})
                          </span>
                          <span>
                            {formatMoney(
                              group.subtotalCents,
                              explore?.mall.currency,
                            )}
                          </span>
                        </div>

                        <div className="mt-2 space-y-2">
                          {group.items.map((entry) => (
                            <div key={entry.menuItem.id} className="space-y-1">
                              <div className="flex items-center justify-between gap-2 text-xs">
                                <span className="font-medium text-slate-700">
                                  {entry.menuItem.name}
                                </span>
                                <div className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-1.5 py-0.5">
                                  <button
                                    type="button"
                                    onClick={() =>
                                      updateQuantity(entry.menuItem.id, -1)
                                    }
                                    className="text-slate-600 hover:text-orange-600"
                                  >
                                    <Minus className="h-3 w-3" />
                                  </button>
                                  <span className="min-w-4 text-center font-bold">
                                    {entry.quantity}
                                  </span>
                                  <button
                                    type="button"
                                    onClick={() =>
                                      updateQuantity(entry.menuItem.id, 1)
                                    }
                                    className="text-slate-600 hover:text-orange-600"
                                  >
                                    <Plus className="h-3 w-3" />
                                  </button>
                                </div>
                              </div>
                              <input
                                type="text"
                                value={entry.notes ?? ''}
                                onChange={(e) =>
                                  updateNotes(entry.menuItem.id, e.target.value)
                                }
                                placeholder="Kitchen note (optional)..."
                                className="w-full rounded-md border border-slate-200 bg-white px-2 py-1 text-[11px] text-slate-700 placeholder:text-slate-400 focus:border-orange-400 focus:outline-none"
                              />
                            </div>
                          ))}
                        </div>
                      </div>
                    ))}
                  </div>

                  {/* Customer Info */}
                  <div className="space-y-2 border-t border-slate-100 pt-3">
                    <div className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                      Pickup Contact
                    </div>
                    <div className="grid grid-cols-2 gap-2">
                      <input type="text" value={customerName} onChange={(e) => setCustomerName(e.target.value)} placeholder="Your name" required className="rounded-lg border border-slate-200 px-3 py-2 text-xs text-slate-900 focus:border-orange-500 focus:outline-none" />
                    </div>
                    <p className="text-[11px] text-slate-500">{verifiedContact || 'Your verified email or mobile number will be used for pickup updates.'}</p>
                  </div>

                  {/* Payment Method */}
                  <div className="space-y-2">
                    <div className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                      Payment Method
                    </div>
                    <div className="grid grid-cols-3 gap-2">
                      {(
                        [
                          { id: 'UPI', label: 'UPI', Icon: Smartphone },
                          { id: 'CARD', label: 'Card', Icon: CreditCard },
                          { id: 'WALLET', label: 'Wallet', Icon: Wallet },
                        ] as const
                      ).map(({ id, label, Icon }) => {
                        const active = paymentMethod === id;
                        return (
                          <button
                            key={id}
                            type="button"
                            onClick={() => setPaymentMethod(id)}
                            className={`flex items-center justify-center gap-1.5 rounded-lg border py-2 text-xs font-semibold transition ${
                              active
                                ? 'border-orange-600 bg-orange-50 text-orange-800'
                                : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                            }`}
                          >
                            <Icon className="h-3.5 w-3.5" />
                            {label}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* Totals */}
                  <div className="space-y-1.5 border-t border-slate-100 pt-3 text-xs text-slate-600">
                    <div className="flex justify-between">
                      <span>Items Subtotal</span>
                      <span>
                        {formatMoney(
                          cartSummary.subtotalCents,
                          explore?.mall.currency,
                        )}
                      </span>
                    </div>
                    <div className="flex justify-between">
                      <span>GST included in item prices</span>
                      <span>
                        {formatMoney(cartSummary.taxCents, explore?.mall.currency)}
                      </span>
                    </div>
                    <div className="flex justify-between">
                      <span>Platform Convenience Fee</span>
                      <span>
                        {formatMoney(
                          cartSummary.platformFeeCents,
                          explore?.mall.currency,
                        )}
                      </span>
                    </div>
                    <div className="flex justify-between border-t border-slate-100 pt-2 text-sm font-bold text-slate-900">
                      <span>Total Payable</span>
                      <span>
                        {formatMoney(
                          cartSummary.totalCents,
                          explore?.mall.currency,
                        )}
                      </span>
                    </div>
                  </div>

                  {checkoutError && (
                    <div className="rounded-lg bg-rose-50 px-3 py-2 text-xs text-rose-700">
                      {checkoutError}
                    </div>
                  )}

                  <button
                    type="button"
                    disabled={checkoutBusy}
                    onClick={handleCheckout}
                    className="w-full rounded-xl bg-orange-600 py-3 text-sm font-bold text-white shadow-sm transition hover:bg-orange-700 disabled:opacity-50"
                  >
                    {checkoutBusy
                      ? 'Creating Order...'
                      : `Pay ${formatMoney(cartSummary.totalCents, explore?.mall.currency)} & Place Order`}
                  </button>
                </div>
              )}
            </div>
          </aside>
        </div>
      </main>

      {/* Sandbox Payment Gateway Modal */}
      {pendingCheckout && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-sm">
          <div className="w-full max-w-md rounded-2xl bg-white p-6 shadow-2xl">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div>
                <span className="rounded-md bg-indigo-100 px-2 py-0.5 text-[11px] font-bold uppercase text-indigo-800">
                  Sandbox Payment Gateway
                </span>
                <h3 className="mt-1 text-lg font-bold text-slate-900">
                  Authorize {pendingCheckout.paymentIntent.method} Payment
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setPendingCheckout(null)}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="mt-4 rounded-xl bg-slate-50 p-4">
              <div className="flex items-center justify-between text-sm">
                <span className="text-slate-600">Order Reference</span>
                <span className="font-mono text-xs font-semibold text-slate-800">
                  {pendingCheckout.order.id}
                </span>
              </div>
              <div className="mt-2 flex items-center justify-between text-sm">
                <span className="text-slate-600">Outlets Receiving Orders</span>
                <span className="font-semibold text-slate-900">
                  {cartSummary.outletCount}{' '}
                  {cartSummary.outletCount === 1 ? 'stall' : 'stalls'}
                </span>
              </div>
              <div className="mt-3 flex items-center justify-between border-t border-slate-200 pt-3 text-base font-bold text-slate-900">
                <span>Amount</span>
                <span>
                  {formatMoney(
                    pendingCheckout.paymentIntent.amountCents,
                    pendingCheckout.paymentIntent.currency,
                  )}
                </span>
              </div>
            </div>

            {paymentFeedback && (
              <div className="mt-3 rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs text-rose-800">
                {paymentFeedback}
              </div>
            )}

            <p className="mt-4 text-xs text-slate-500">
              Confirming payment atomically splits your tray and broadcasts each
              sub-order live to the corresponding outlet&apos;s Order Book.
            </p>

            <div className="mt-5 space-y-2.5">
              <button
                type="button"
                disabled={paymentBusy}
                onClick={() => handleConfirmPayment('SUCCESS')}
                className="w-full rounded-xl bg-emerald-600 py-3 text-sm font-bold text-white shadow-sm hover:bg-emerald-700 disabled:opacity-50"
              >
                {paymentBusy ? 'Processing...' : 'Complete Payment (Simulate Success)'}
              </button>
              <button
                type="button"
                disabled={paymentBusy}
                onClick={() => handleConfirmPayment('FAILED')}
                className="w-full rounded-xl border border-rose-200 bg-rose-50 py-2.5 text-xs font-semibold text-rose-700 hover:bg-rose-100 disabled:opacity-50"
              >
                Simulate Payment Declined
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
