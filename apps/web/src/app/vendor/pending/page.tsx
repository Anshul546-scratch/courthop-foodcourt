'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { apiClient } from '@/lib/client';
import { clearVendorSession, getVendorSession } from '@/lib/vendor-session';

export default function PendingVendorPage() {
  const router = useRouter();
  const [application, setApplication] = useState<{ outletName: string; status: string } | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!getVendorSession()) {
      router.replace('/vendor/login');
      return;
    }
    apiClient.getVendorApplicationStatus()
      .then(setApplication)
      .catch((err) => setError(err instanceof Error ? err.message : 'Unable to load application'));
  }, [router]);

  async function signOut() {
    try {
      await apiClient.logoutVendor();
    } finally {
      clearVendorSession();
      router.replace('/vendor/login');
    }
  }

  return (
    <main className="grid min-h-screen place-items-center bg-slate-50 p-4">
      <section className="w-full max-w-lg rounded-3xl border border-slate-200 bg-white p-8 shadow-sm">
        <p className="text-xs font-bold uppercase tracking-wider text-orange-700">ShopHop vendor</p>
        <h1 className="mt-2 text-2xl font-black text-slate-950">{application?.outletName ?? 'Outlet application'}</h1>
        {error ? <p role="alert" className="mt-4 text-sm text-rose-700">{error}</p> : (
          <p className="mt-4 text-sm leading-6 text-slate-600">
            {application?.status === 'PENDING' ? 'Your outlet login has been created. Your outlet is awaiting admin approval and cannot go live yet.'
              : application?.status === 'APPROVED' ? 'Your outlet was approved. Sign in again to open your dashboard.'
              : application?.status === 'REJECTED' ? 'Your outlet application was not approved.'
              : 'Loading application status…'}
          </p>
        )}
        <button type="button" onClick={signOut} className="mt-6 rounded-xl bg-orange-600 px-4 py-3 text-sm font-bold text-white hover:bg-orange-700">Sign out</button>
      </section>
    </main>
  );
}
