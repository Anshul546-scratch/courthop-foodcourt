import type { Metadata } from 'next';
import { resolveServerApiUrl } from '@/lib/client';
import './globals.css';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'CourtHop — Mall & Food Court Multi-Outlet Ordering',
  description:
    'Explore mall food court outlets, filter cuisines and dietary preferences, order across multiple stalls in one checkout, and track live kitchen status.',
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const runtimeApiUrl = resolveServerApiUrl();

  return (
    <html lang="en">
      <body className="min-h-screen antialiased">
        <script
          dangerouslySetInnerHTML={{
            __html: `window.__COURTHOP_API_URL__ = ${JSON.stringify(runtimeApiUrl)};`,
          }}
        />
        {children}
      </body>
    </html>
  );
}
