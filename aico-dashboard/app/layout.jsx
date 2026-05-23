import './globals.css';
import AuthGuard from '@/components/AuthGuard';
import Sidebar from '@/components/Sidebar';
import { headers } from 'next/headers';

export const metadata = {
  title: 'AICO Ops Console',
  description: 'Real-time monitor and control for the AICO autonomous agent system',
};

export default function RootLayout({ children }) {
  return (
    <html lang="en" className="dark">
      <body>
        <AuthGuard>
          <ConditionalShell>{children}</ConditionalShell>
        </AuthGuard>
      </body>
    </html>
  );
}

function ConditionalShell({ children }) {
  // Login page has no sidebar; everything else does.
  // The actual conditional is in the page itself; we always render the sidebar here,
  // and the login page intentionally takes over the full viewport with its own layout.
  return (
    <div className="min-h-screen flex">
      <SidebarSlot />
      <main className="flex-1 px-8 py-6 max-w-[1600px] w-full">
        {children}
      </main>
    </div>
  );
}

function SidebarSlot() {
  // Server component cannot use usePathname, so the sidebar handles its own
  // conditional via the login page's full-bleed layout. Simpler: always render
  // sidebar; login page styles itself to overlap the full viewport.
  return <Sidebar />;
}
