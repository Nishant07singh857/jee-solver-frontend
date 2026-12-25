// lib/theme.js — premium dashboard/admin theme (light/dark).
// Research rang: neela focus/shaanti, teal-hara progress/aankh
// aaram, amber sirf coins/streak, laal sirf alert. Dark roop
// styles/Dashboard.module.css + AdminPremium.module.css mein
// html[data-premium-theme='dark'] ke neeche hai.
// Pasand localStorage mein save hoti hai; pehli baar device ki
// prefers-color-scheme setting chalti hai. Flash rokne ke liye
// wahi faisla pages/_document.js ka inline script page khulne
// se pehle laga deta hai — key wahan bhi yahi hai.
export const THEME_STORAGE_KEY = 'jee-solver-theme';
export const THEME_ATTRIBUTE = 'data-premium-theme';

export function resolveTheme(saved, prefersDark) {
  if (saved === 'dark' || saved === 'light') return saved;
  return prefersDark ? 'dark' : 'light';
}

export function nextTheme(current) {
  return current === 'dark' ? 'light' : 'dark';
}

export function currentTheme() {
  if (typeof document === 'undefined') return 'light';
  return document.documentElement.getAttribute(THEME_ATTRIBUTE) === 'dark'
    ? 'dark'
    : 'light';
}

export function applyTheme(theme) {
  if (typeof document === 'undefined') return theme;
  const resolved = theme === 'dark' ? 'dark' : 'light';
  document.documentElement.setAttribute(THEME_ATTRIBUTE, resolved);
  document.documentElement.style.colorScheme = resolved;
  window.dispatchEvent(new Event('jee-theme-change'));
  try {
    window.localStorage.setItem(THEME_STORAGE_KEY, resolved);
  } catch {
    /* private mode: pasand save na ho toh bhi theme lag jaaye */
  }
  return resolved;
}
