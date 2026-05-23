'use client';
import { useEffect, useState } from 'react';
import { useRouter, usePathname } from 'next/navigation';
import { getToken, aico, clearSession } from '@/lib/api';

// AuthGuard verifies the in-localStorage token still validates server-side
// before mounting the protected app shell. Without this, a stale token
// (e.g. from before a backend restart) would let the UI render in
// "Signed in as ..." state while every API call 401s. We probe /me; the
// request layer automatically attempts a refresh and clears+redirects on
// failure.

export default function AuthGuard({ children }) {
  const router = useRouter();
  const pathname = usePathname();
  const [state, setState] = useState('checking'); // 'checking' | 'ok' | 'no-token'

  useEffect(() => {
    let alive = true;
    if (pathname === '/login') { setState('ok'); return; }

    const token = getToken();
    if (!token) {
      router.replace('/login?next=' + encodeURIComponent(pathname));
      setState('no-token');
      return;
    }

    // Probe /me. The request layer auto-refreshes on 401 and redirects on
    // refresh failure — so by the time this awaits, either:
    //   - 200: token is valid (or was just refreshed)
    //   - thrown: refresh failed, redirect already in flight
    aico.me()
      .then(() => { if (alive) setState('ok'); })
      .catch(() => {
        if (!alive) return;
        clearSession();
        router.replace('/login?next=' + encodeURIComponent(pathname));
        setState('no-token');
      });

    return () => { alive = false; };
  }, [pathname, router]);

  if (state === 'ok') return children;
  if (state === 'no-token' && pathname === '/login') return children;

  return (
    <div className="flex items-center justify-center h-screen gap-3 text-slate-400">
      <div className="spinner" />
      <span className="text-sm">Verifying session…</span>
    </div>
  );
}
