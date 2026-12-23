/** @type {import('next').NextConfig} */
// P2: purana next-pwa (5.6.0, unmaintained) hata kar uska maintained
// fork @ducanh2912/next-pwa lagaya — options wahi hain (dest/register/
// skipWaiting), service worker public/sw.js mein banta hai.
const withPWA = require('@ducanh2912/next-pwa').default({
  dest: 'public',
  disable: process.env.NODE_ENV === 'development',
  register: true,
  skipWaiting: true,
});

// Security headers (P3 re-audit, config level). The enforcing set is
// safe for this app as-is. CSP is report-only for now: the pages
// router has no nonce plumbing, Firebase/Fonts/freesound
// origins must all be allowlisted, and a wrong enforcing CSP would
// break login/voice in production. Promotion path: deploy with
// report-only, watch browser console violations on every route
// (login, battle, voice, photo), fix the allowlist, then rename the
// header to Content-Security-Policy. connect-src is built from the
// same env the bundle uses, so the real backend/Firebase origins are
// allowlisted without hardcoding them here.
const connectSrc = ["'self'", 'https://*.googleapis.com', 'wss://*.firebaseio.com'];
try {
  if (process.env.NEXT_PUBLIC_API_URL) {
    connectSrc.push(new URL(process.env.NEXT_PUBLIC_API_URL).origin);
  }
} catch {
  // Malformed API URL: the app itself will fail loudly elsewhere;
  // config loading must not crash the build over a header.
}
if (process.env.NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN) {
  connectSrc.push(`https://${process.env.NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN}`);
}
const cspReportOnly = [
  "default-src 'self'",
  "script-src 'self' 'unsafe-inline' 'unsafe-eval'",
  "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
  "font-src 'self' data: https://fonts.gstatic.com",
  "img-src 'self' data: blob: https:",
  "media-src 'self' blob: https://cdn.freesound.org",
  `connect-src ${connectSrc.join(' ')}`,
  "worker-src 'self' blob:",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'",
].join('; ');

const securityHeaders = [
  { key: 'X-Content-Type-Options', value: 'nosniff' },
  { key: 'X-Frame-Options', value: 'DENY' },
  { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
  // Browsers ignore HSTS received over plain http, so this is safe
  // in local dev and protects the production https deployment.
  // includeSubDomains is deliberately omitted until every subdomain
  // is known to be https-only.
  { key: 'Strict-Transport-Security', value: 'max-age=31536000' },
  {
    key: 'Permissions-Policy',
    // Camera/microphone stay available to this origin only (photo
    // solver + voice mentor need them); the rest is off.
    value: 'camera=(self), microphone=(self), geolocation=(), payment=(), usb=()',
  },
  { key: 'Content-Security-Policy-Report-Only', value: cspReportOnly },
];

const nextConfig = {
  reactStrictMode: true,
  poweredByHeader: false,
  async headers() {
    // L15 CDN: Vercel/any CDN ko code se sahi Cache-Control do.
    // - /_next/static hashed assets: naam badle toh URL badle, isliye
    //   immutable 1 saal safe hai.
    // - icons/hero/favicon hashed nahi hain: 1 din + stale-while-
    //   revalidate, taaki icon badlo toh purana hamesha na atke.
    // - manifest chhota aur kabhi-kabhi badalta hai: 1 ghanta.
    // - sw.js kabhi cache mat karo, warna PWA update atka rahega.
    const cache = (value) => [{ key: 'Cache-Control', value }];
    return [
      { source: '/:path*', headers: securityHeaders },
      { source: '/_next/static/:path*', headers: cache('public, max-age=31536000, immutable') },
      { source: '/icons/:path*', headers: cache('public, max-age=86400, stale-while-revalidate=604800') },
      { source: '/hero-illustration.jpeg', headers: cache('public, max-age=86400, stale-while-revalidate=604800') },
      { source: '/favicon.ico', headers: cache('public, max-age=86400, stale-while-revalidate=604800') },
      { source: '/manifest.json', headers: cache('public, max-age=3600, stale-while-revalidate=86400') },
      { source: '/sw.js', headers: cache('public, max-age=0, must-revalidate') },
    ];
  },
  images: {
    // P3: pehle unoptimized:true tha — hero image har device par
    // poori 1024px jaati thi. Ab Next sahi size/format (avif/webp)
    // deta hai. (Static-export deploy ho toh ye wapas band karna
    // padega; maujooda deploy next start / Docker hai.)
    formats: ['image/avif', 'image/webp'],
    // Optimized variants CDN par 1 din rakho (default 60s bahut kam hai).
    minimumCacheTTL: 86400,
  }
};

module.exports = withPWA(nextConfig);
