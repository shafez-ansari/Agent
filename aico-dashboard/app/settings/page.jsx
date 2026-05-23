'use client';
import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { aico, getUser, logout, API } from '@/lib/api';
import Pill from '@/components/Pill';

export default function SettingsPage() {
  const router = useRouter();
  const [user, setUser] = useState(null);
  const [health, setHealth] = useState(null);
  const [err, setErr] = useState('');

  useEffect(() => {
    setUser(getUser());
    aico.health().then(setHealth).catch(e => setErr(e.message));
  }, []);

  async function handleLogout() {
    await logout();
    router.push('/login');
  }

  return (
    <div className="space-y-6">
      <header>
        <h1 className="text-2xl font-bold">Settings</h1>
        <p className="text-sm text-slate-400 mt-1">Session, backend health, and theme preferences.</p>
      </header>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        <div className="card">
          <div className="card-header">Session</div>
          <div className="card-body space-y-3 text-sm">
            <Row label="User" value={user?.sub || '—'} />
            <Row label="Roles" value={(user?.roles || []).join(', ') || '—'} />
            <Row label="Backend API" value={API} mono />
            <div className="pt-3"><button className="btn btn-danger" onClick={handleLogout}>Log out</button></div>
          </div>
        </div>

        <div className="card">
          <div className="card-header">
            Backend health
            <Pill kind={health ? 'ok' : err ? 'fail' : 'idle'}>{health ? 'reachable' : err ? 'error' : 'checking'}</Pill>
          </div>
          <div className="card-body space-y-3 text-sm">
            {err && <div className="text-rose-400 text-xs">{err}</div>}
            {health && (
              <>
                <Row label="Service" value={health.service} />
                <Row label="Version" value={health.version} mono />
                <Row label="Status" value={health.status} />
                <Row label="Features" value={(health.features || []).join(' · ')} />
              </>
            )}
          </div>
        </div>
      </div>

      <div className="card">
        <div className="card-header">Theme</div>
        <div className="card-body text-sm text-slate-300">
          AICO Ops Console is dark by default (system theme override coming in a future release).
          <div className="mt-3 flex gap-2">
            <button className="btn" disabled>Dark (current)</button>
            <button className="btn" disabled>Light</button>
          </div>
        </div>
      </div>
    </div>
  );
}

function Row({ label, value, mono }) {
  return (
    <div className="flex items-start justify-between gap-3">
      <div className="text-slate-500 text-xs uppercase tracking-wider">{label}</div>
      <div className={`text-right break-words ${mono ? 'font-mono text-xs' : ''}`}>{value}</div>
    </div>
  );
}
