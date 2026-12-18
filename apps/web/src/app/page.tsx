import Link from 'next/link';
import { ArrowRight, MapPin, ShoppingBag, Store } from 'lucide-react';

export default function HomePage() {
  return (
    <main className="min-h-screen bg-slate-50">
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-5 py-4">
          <Link href="/" className="text-xl font-black tracking-tight text-slate-950">ShopHop</Link>
          <nav className="flex items-center gap-2">
            <Link href="/order" className="rounded-xl px-4 py-2 text-sm font-bold text-slate-700 hover:bg-slate-100">Place your order</Link>
            <Link href="/customer/login" className="rounded-xl bg-orange-600 px-4 py-2 text-sm font-bold text-white hover:bg-orange-700">Login</Link>
          </nav>
        </div>
      </header>
      <section className="mx-auto grid min-h-[calc(100vh-73px)] max-w-6xl items-center gap-12 px-5 py-16 lg:grid-cols-[1.1fr_0.9fr]">
        <div>
          <p className="inline-flex items-center gap-2 rounded-full bg-orange-100 px-3 py-1.5 text-xs font-bold uppercase tracking-wider text-orange-800"><MapPin className="h-4 w-4" /> Your food court, one hop away</p>
          <h1 className="mt-6 max-w-2xl text-5xl font-black leading-tight tracking-tight text-slate-950 sm:text-6xl">Great food from every stall. <span className="text-orange-600">One easy order.</span></h1>
          <p className="mt-5 max-w-xl text-lg leading-8 text-slate-600">Choose a nearby food court, explore the menus, and follow your order from preparation to pickup.</p>
          <div className="mt-8 flex flex-wrap gap-3">
            <Link href="/order" className="inline-flex items-center gap-2 rounded-xl bg-orange-600 px-5 py-3.5 text-sm font-bold text-white hover:bg-orange-700">Place your order <ArrowRight className="h-4 w-4" /></Link>
            <Link href="/customer/login" className="inline-flex items-center gap-2 rounded-xl border border-slate-300 bg-white px-5 py-3.5 text-sm font-bold text-slate-700 hover:bg-slate-100">Customer login</Link>
          </div>
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="rounded-3xl bg-slate-900 p-7 text-white sm:col-span-2"><ShoppingBag className="h-7 w-7 text-orange-400" /><h2 className="mt-5 text-2xl font-black">More choice, less waiting</h2><p className="mt-2 text-sm leading-6 text-slate-300">Browse food court stalls and combine dishes from multiple outlets into one checkout.</p></div>
          <div className="rounded-3xl border border-slate-200 bg-white p-6"><MapPin className="h-6 w-6 text-orange-600" /><h3 className="mt-4 font-bold text-slate-900">Find your food court</h3><p className="mt-1 text-sm leading-5 text-slate-500">Pick a food court near your location or search by pincode.</p></div>
          <div className="rounded-3xl border border-slate-200 bg-white p-6"><Store className="h-6 w-6 text-orange-600" /><h3 className="mt-4 font-bold text-slate-900">Track every order</h3><p className="mt-1 text-sm leading-5 text-slate-500">Get live updates as outlets accept and prepare your order.</p></div>
        </div>
      </section>
    </main>
  );
}
