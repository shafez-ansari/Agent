'use client';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { logout, getUser } from '@/lib/api';
import { useEffect, useState } from 'react';

const NAV = [
  { href: '/',                label: 'Dashboard',        icon: '▦' },
  { href: '/command-center',  label: 'Command Center',   icon: '⌘' },
  { href: '/agents',          label: 'Agents',           icon: '◇' },
  { href: '/tasks',           label: 'Tasks',            icon: '◉' },
  { href: '/deployments',     label: 'Deployments',      icon: '↗' },
  { href: '/memory',          label: 'Memory / Logs',    icon: '▤' },
  { href: '/settings',        label: 'Settings',         icon: '⚙' },
];

export default function Sidebar() {
  const pathname = usePathname();
  const router = useRouter();
  const [user, setUser] = useState(null);

  useEffect(() => { setUser(getUser()); }, []);

  async function handleLogout() {
    await logout();
    router.push('/login');
  }

  return (
    <aside className="w-64 shrink-0 h-screen sticky top-0 px-4 py-6 flex flex-col gap-1 border-r border-white/5 bg-black/20">
      <div className="px-3 mb-6">
        <div className="text-xl font-extrabold tracking-tight">
          <span className="text-indigo-400">AI</span>CO
        </div>
        <div className="text-[11px] text-slate-500 uppercase tracking-wider">Ops Console</div>
      </div>

      <nav className="flex-1 flex flex-col gap-0.5">
        {NAV.map(item => {
          const active = pathname === item.href || (item.href !== '/' && pathname.startsWith(item.href));
          return (
            <Link
              key={item.href}
              href={item.href}
              className={`flex items-center gap-3 px-3 py-2 rounded-lg text-sm transition ${
                active
                  ? 'bg-white/10 text-white border border-white/10'
                  : 'text-slate-400 hover:bg-white/5 hover:text-slate-200'
              }`}
            >
              <span className="w-4 text-center text-base opacity-80">{item.icon}</span>
              <span>{item.label}</span>
            </Link>
          );
        })}
      </nav>

      <div className="mt-auto px-3 pt-4 border-t border-white/5 text-xs text-slate-400">
        {user ? (
          <>
            <div className="mb-1">Signed in as <span className="text-slate-200 font-semibold">{user.sub}</span></div>
            <div className="mb-3 flex flex-wrap gap-1">
              {(user.roles || []).map(r => <span key={r} className="pill pill-info">{r}</span>)}
            </div>
            <button className="btn btn-danger w-full" onClick={handleLogout}>Logout</button>
          </>
        ) : (
          <Link href="/login" className="btn w-full">Login</Link>
        )}
      </div>
    </aside>
  );
}
