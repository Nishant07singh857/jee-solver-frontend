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

// Security headers (P3 re-audit, config level).
// Runtime fix L-6: CSP ab ENFORCING hai (pehle Report-Only tha).
// Allowlist poori ki gayi hai: connect-src mein Sentry ingest origin
// (DSN se) aur frame-src mein Firebase auth iframe (authDomain +
// accounts.google.com) — ye dono gayab the aur enforce karne par
// login/error-tracking toot-ta. connect-src usi env se banta hai jo
// bundle use karta hai, isliye asal backend/Firebase origins bina
// hardcode kiye allowlist hote hain.
// Bachi hui kamzori (flag): script-src mein 'unsafe-inline' +
// 'unsafe-eval' abhi bhi hai kyunki pages router mein nonce
// plumbing nahi hai aur Next/styled-jsx inline script/style
// chahiye. Enforcing CSP phir bhi bahari script/frame/connect
// origins rokta hai; nonce wala sakht CSP alag kaam hai.
// Deploy par asal Firebase/Sentry ke saath ek baar browser console
// mein violations zaroor dekho (yahan asal keys nahi the).
const connectSrc = ["'self'", 'https://*.googleapis.com', 'wss://*.firebaseio.com'];
try {
  if (process.env.NEXT_PUBLIC_SENTRY_DSN) {
    connectSrc.push(new URL(process.env.NEXT_PUBLIC_SENTRY_DSN).origin);
  }
} catch {
  // Malformed DSN: error tracking khud fail hoga, config nahi.
}
const frameSrc = ["'self'", 'https://accounts.google.com'];
if (process.env.NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN) {
  frameSrc.push(`https://${process.env.NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN}`);
}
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
const csp = [
  "default-src 'self'",
  "script-src 'self' 'unsafe-inline' 'unsafe-eval'",
  "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
  "font-src 'self' data: https://fonts.gstatic.com",
  "img-src 'self' data: blob: https:",
  "media-src 'self' blob: https://cdn.freesound.org",
  `connect-src ${connectSrc.join(' ')}`,
  "worker-src 'self' blob:",
  `frame-src ${frameSrc.join(' ')}`,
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
  { key: 'Content-Security-Policy', value: csp },
];

const nextConfig = {
  reactStrictMode: true,
  poweredByHeader: false,
  // Runtime fix L-5: /signup aur /photo-solver pehle client
  // useEffect redirect the (flash + bina JS atke). Ab server 308.
  // Page files bhi hata di gayi hain; purane links yahin se jaate
  // hain. permanent:false = 308 (method preserve, cache sakht nahi).
  async redirects() {
    return [
      { source: '/signup', destination: '/login', permanent: false },
      { source: '/photo-solver', destination: '/photo-ai?tab=ncert', permanent: false },
    ];
  },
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
