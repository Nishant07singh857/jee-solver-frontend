// lib/config.js — backend base URL ki ek hi jagah + production validation.
//
// Dev/test mein env na ho toh localhost default chalta hai. Production
// build mein NEXT_PUBLIC_API_URL zaroori hai: missing, non-https,
// localhost/127.0.0.1, ya /api/v1 suffix ke bina wala URL build ko
// yahin fail kar deta hai — warna har visitor ka browser apne hi
// localhost ko call karta aur app chup-chaap toota rehta (quality
// sweep F3). Local production-build smoke ke liye explicit escape:
// NEXT_PUBLIC_ALLOW_LOCAL_API=true (deploy par kabhi mat lagao).

export function validateApiUrl(raw, { nodeEnv, allowLocal } = {}) {
  const value = typeof raw === 'string' ? raw.trim().replace(/\/+$/, '') : '';
  if (!value) {
    if (nodeEnv === 'production' && !allowLocal) {
      return { ok: false, error: 'NEXT_PUBLIC_API_URL is required for production builds (e.g. https://api.example.com/api/v1).' };
    }
    return { ok: true, url: 'http://localhost:8000/api/v1' };
  }
  let parsed;
  try {
    parsed = new URL(value);
  } catch {
    return { ok: false, error: `NEXT_PUBLIC_API_URL is not a valid absolute URL: ${value}` };
  }
  if (!parsed.pathname.replace(/\/+$/, '').endsWith('/api/v1')) {
    return { ok: false, error: 'NEXT_PUBLIC_API_URL must end with /api/v1.' };
  }
  const isLocal = ['localhost', '127.0.0.1', '::1'].includes(parsed.hostname);
  if (nodeEnv === 'production' && !allowLocal) {
    if (parsed.protocol !== 'https:') {
      return { ok: false, error: 'NEXT_PUBLIC_API_URL must use https in production.' };
    }
    if (isLocal) {
      return { ok: false, error: 'NEXT_PUBLIC_API_URL must not point to localhost in production.' };
    }
  }
  return { ok: true, url: value };
}

const checked = validateApiUrl(process.env.NEXT_PUBLIC_API_URL, {
  nodeEnv: process.env.NODE_ENV,
  allowLocal: process.env.NEXT_PUBLIC_ALLOW_LOCAL_API === 'true',
});
if (!checked.ok) {
  throw new Error(`[jee-solver] ${checked.error}`);
}

export const API_BASE_URL = checked.url;
