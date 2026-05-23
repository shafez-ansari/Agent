'use client';
import { Suspense, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { login } from '@/lib/api';

export const dynamic = 'force-dynamic';

export default function LoginPage() {
  return (
    <Suspense fallback={<div className="fixed inset-0 z-50 flex items-center justify-center"><div className="spinner" /></div>}>
      <LoginForm />
    </Suspense>
  );
}

function LoginForm() {
  const router = useRouter();
  const params = useSearchParams();
  const next = params.get('next') || '/';
  const [username, setU] = useState('alice');
  const [password, setP] = useState('alice-pw');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);

  async function submit(e) {
    e.preventDefault();
    setErr(''); setBusy(true);
    try {
      await login(username, password);
      router.replace(next);
    } catch (e) {
      setErr(e.body?.error || e.message || 'login failed');
    } finally { setBusy(false); }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-bg">
      <div className="w-full max-w-md mx-4">
        <div className="text-center mb-8">
          <div className="text-3xl font-extrabold tracking-tight">
            <span className="text-indigo-400">AI</span>CO
          </div>
          <div className="mt-1 text-sm text-slate-400">Ops Console — sign in</div>
        </div>

        <form onSubmit={submit} className="card">
          <div className="card-body space-y-4">
            <div>
              <label className="block text-xs uppercase tracking-wider text-slate-400 mb-1">Username</label>
              <input
                value={username} onChange={e => setU(e.target.value)}
                className="w-full bg-black/30 border border-white/10 rounded-lg px-3 py-2 text-sm focus:outline-none focus:border-indigo-400"
                autoFocus required
              />
            </div>
            <div>
              <label className="block text-xs uppercase tracking-wider text-slate-400 mb-1">Password</label>
              <input
                type="password" value={password} onChange={e => setP(e.target.value)}
                className="w-full bg-black/30 border border-white/10 rounded-lg px-3 py-2 text-sm focus:outline-none focus:border-indigo-400"
                required
              />
            </div>

            {err && (
              <div className="text-xs text-rose-400 bg-rose-500/10 border border-rose-500/30 rounded-md px-3 py-2">
                {err}
              </div>
            )}

            <button type="submit" disabled={busy} className="btn btn-primary w-full">
              {busy ? <span className="spinner" /> : 'Sign in'}
            </button>
          </div>
        </form>

        <div className="mt-6 text-center text-xs text-slate-500">
          Demo credentials:
          <span className="font-mono ml-1">alice/alice-pw</span> (admin) ·{' '}
          <span className="font-mono">bob/bob-pw</span> (member) ·{' '}
          <span className="font-mono">carol/carol-pw</span> (viewer)
        </div>
      </div>
    </div>
  );
}
