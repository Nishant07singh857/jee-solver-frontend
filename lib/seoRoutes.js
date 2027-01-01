// lib/seoRoutes.js — sitemap/robots ka ek hi sach (L-4).
//
// Sirf public, bina-login khulne wale page index hone chahiye.
// Protected routes robots mein disallow hain taaki crawler login
// redirect wale page index na kare. Origin request host se banta
// hai (koi hardcoded domain nahi jo custom domain par galat ho).

export const PUBLIC_ROUTES = [
  { path: '/', changefreq: 'weekly', priority: '1.0' },
  { path: '/formulas', changefreq: 'monthly', priority: '0.8' },
  { path: '/offline-quiz', changefreq: 'monthly', priority: '0.7' },
  { path: '/wellness', changefreq: 'monthly', priority: '0.6' },
  // /login sitemap mein nahi: login page index karna theek nahi,
  // _app use noindex bhi deta hai.
];

export const PROTECTED_ROUTES = [
  '/admin', '/assessment', '/battle', '/dashboard', '/examiner',
  '/leaderboard', '/mock-results', '/mock-test', '/ncert-mock',
  '/photo-ai', '/practice', '/profile', '/progress', '/questions',
  '/quiz', '/results', '/revision', '/revision-shorts', '/solve',
  '/store',
];

function escapeXml(value) {
  return String(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

// Host header sirf saaf hostname[:port] ho tabhi maano; warna
// sitemap mein ajeeb origin ghus sakta hai.
export function requestOrigin(headers = {}) {
  const host = String(headers['x-forwarded-host'] || headers.host || '')
    .split(',')[0].trim().toLowerCase();
  if (!/^[a-z0-9.-]+(?::\d{1,5})?$/.test(host)) return null;
  const proto = String(headers['x-forwarded-proto'] || '')
    .split(',')[0].trim().toLowerCase();
  const scheme = proto === 'http' || proto === 'https'
    ? proto
    : (host.startsWith('localhost') || host.startsWith('127.')
      ? 'http' : 'https');
  return `${scheme}://${host}`;
}

// lastmod: content aakhri baar kab badla, iska imaandaar sanket.
// Har deploy par jhoothi taaza tareekh nahi lagate.
export const SITEMAP_LASTMOD = '2027-01-01';

export function buildSitemapXml(origin) {
  const urls = PUBLIC_ROUTES.map((route) => [
    '  <url>',
    `    <loc>${escapeXml(`${origin}${route.path}`)}</loc>`,
    `    <lastmod>${SITEMAP_LASTMOD}</lastmod>`,
    `    <changefreq>${route.changefreq}</changefreq>`,
    `    <priority>${route.priority}</priority>`,
    '  </url>',
  ].join('\n')).join('\n');
  return `<?xml version="1.0" encoding="UTF-8"?>\n`
    + `<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n`
    + `${urls}\n</urlset>\n`;
}

export function buildRobotsTxt(origin) {
  const lines = [
    'User-agent: *',
    'Allow: /',
    ...PROTECTED_ROUTES.map((route) => `Disallow: ${route}`),
    'Disallow: /login',
  ];
  if (origin) lines.push('', `Sitemap: ${origin}/sitemap.xml`);
  return `${lines.join('\n')}\n`;
}
