// components/ThemeToggle.js — suraj/chaand toggle, dashboard
// aur admin dono ke top bar mein. Haalat html ke
// data-premium-theme se padhta hai (jo _document ka inline
// script pehle hi laga chuka hota hai, isliye flash nahi).
import { useSyncExternalStore } from 'react';
import { Moon, Sun } from 'lucide-react';
import { applyTheme, currentTheme, nextTheme } from '../lib/theme';

function subscribe(onChange) {
  window.addEventListener('jee-theme-change', onChange);
  window.addEventListener('storage', onChange);
  return () => {
    window.removeEventListener('jee-theme-change', onChange);
    window.removeEventListener('storage', onChange);
  };
}

export default function ThemeToggle({ className }) {
  const theme = useSyncExternalStore(subscribe, currentTheme, () => 'light');
  const isDark = theme === 'dark';
  return (
    <button
      type="button"
      className={className}
      onClick={() => applyTheme(nextTheme(currentTheme()))}
      aria-pressed={isDark}
      aria-label={isDark ? 'Switch to light mode' : 'Switch to dark mode'}
      title={isDark ? 'Light mode' : 'Dark mode'}
    >
      {isDark
        ? <Sun aria-hidden="true" size={19} />
        : <Moon aria-hidden="true" size={19} />}
    </button>
  );
}
