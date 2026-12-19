'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import type { VendorProfile } from '@foodcourt/shared';
import { Navbar } from '@/components/Navbar';
import { apiClient } from '@/lib/client';
import { getVendorSession } from '@/lib/vendor-session';

export default function VendorProfilePage() {
  const router = useRouter();
  const [profile, setProfile] = useState<VendorProfile | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    if (!getVendorSession()) {
      router.replace('/vendor/login');
      return;
    }
    apiClient.getVendorProfile().then(({ profile: data }) => setProfile(data))
      .catch((err) => setError(err instanceof Error ? err.message : 'Unable to load profile'));
  }, [router]);
  return <main className="min-h-screen bg-slate-100"><Navbar /><div className="mx-auto max-w-4xl px-4 py-8 sm:px-6"><p className="text-xs font-bold uppercase tracking-wider text-orange-700">Outlet profile</p><h1 className="mt-1 text-2xl font-black text-slate-950">{profile?.outlet.name ?? 'Profile'}</h1>{error && <p role="alert" className="mt-4 text-sm text-rose-700">{error}</p>}<section className="mt-5 rounded-2xl border border-slate-200 bg-white p-6"><dl className="grid gap-5 sm:grid-cols-2"><div><dt className="text-xs font-bold uppercase text-slate-500">Login ID</dt><dd className="mt-1 font-semibold">{profile?.loginId ?? '—'}</dd></div><div><dt className="text-xs font-bold uppercase text-slate-500">Outlet status</dt><dd className="mt-1 font-semibold">{profile?.outlet.isOpen ? 'Live' : 'Offline'}</dd></div><div><dt className="text-xs font-bold uppercase text-slate-500">Address</dt><dd className="mt-1 font-semibold">{profile?.outlet.address ?? '—'}</dd></div><div><dt className="text-xs font-bold uppercase text-slate-500">Food court</dt><dd className="mt-1 font-semibold">{profile?.mall.name ?? '—'}</dd></div><div><dt className="text-xs font-bold uppercase text-slate-500">Location</dt><dd className="mt-1 font-semibold">{profile?.mall.city}, {profile?.mall.pincode}</dd></div><div><dt className="text-xs font-bold uppercase text-slate-500">Cuisines</dt><dd className="mt-1 font-semibold">{profile?.outlet.cuisines.join(', ') ?? '—'}</dd></div></dl><div className="mt-5 border-t border-slate-100 pt-4"><h2 className="text-xs font-bold uppercase text-slate-500">Cuisine subcategories</h2>{profile?.outlet.cuisineSubcategories && Object.entries(profile.outlet.cuisineSubcategories).map(([cuisine, subcategories]) => <p key={cuisine} className="mt-2 text-sm"><span className="font-semibold">{cuisine}:</span> {subcategories.join(', ') || '—'}</p>)}</div></section></div></main>;
}
