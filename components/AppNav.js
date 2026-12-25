import React from 'react';
import Link from 'next/link';
import { useRouter } from 'next/router';
import dynamic from 'next/dynamic';
import { Home, BookOpen, Layers, ChartColumn, User } from 'lucide-react';

// Persistent nav (M-13): dashboard ke alawa har protected page par
// wahi 5 main section + notification bell, taaki bell sirf
// dashboard tak seemit na rahe. _app ise sirf authed protected
// routes par lagata hai; focus wale exam pages (quiz/mock/battle/
// assessment) aur dashboard (uska apna nav+bell hai) isse bahar
// hain. Bar fixed nahi hai — page content ke upar baithta hai,
// isliye kisi page ke button/timer ko dhakta nahi.
const NotificationBell = dynamic(() => import('./NotificationBell'), {
  ssr: false,
});

const NAV_ITEMS = [
  { href: '/dashboard', icon: Home, label: 'Dashboard' },
  { href: '/practice', icon: BookOpen, label: 'Practice' },
  { href: '/revision', icon: Layers, label: 'Revision' },
  { href: '/progress', icon: ChartColumn, label: 'Progress' },
  { href: '/profile', icon: User, label: 'Profile' },
];

export default function AppNav() {
  const router = useRouter();
  const pathname = (router && router.pathname) || '';
  return (
    <div
      style={{
        background: 'rgba(15,23,42,0.95)',
        borderBottom: '1px solid rgba(255,255,255,0.1)',
        color: '#e2e8f0',
        fontFamily: "'Inter', sans-serif",
      }}
    >
      <nav
        aria-label="Main sections"
        style={{
          maxWidth: 1100,
          margin: '0 auto',
          padding: '4px 12px',
          display: 'flex',
          alignItems: 'center',
          gap: 4,
        }}
      >
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 2,
            overflowX: 'auto',
            flex: 1,
            minWidth: 0,
          }}
        >
          {NAV_ITEMS.map(({ href, icon: Icon, label }) => {
            const active = pathname === href;
            return (
              <Link
                key={href}
                href={href}
                aria-current={active ? 'page' : undefined}
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 6,
                  minHeight: 44,
                  padding: '6px 10px',
                  borderRadius: 999,
                  whiteSpace: 'nowrap',
                  textDecoration: 'none',
                  fontSize: '0.88rem',
                  fontWeight: active ? 800 : 600,
                  color: active ? '#fff' : '#cbd5e1',
                  background: active ? 'rgba(79,70,229,0.55)' : 'transparent',
                }}
              >
                <Icon size={17} aria-hidden="true" />
                {label}
              </Link>
            );
          })}
        </div>
        <NotificationBell />
      </nav>
    </div>
  );
}
