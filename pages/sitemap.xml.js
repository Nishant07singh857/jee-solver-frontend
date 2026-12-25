// pages/sitemap.xml.js — sirf public routes (L-4), origin
// request host se taaki custom domain par bhi sahi rahe.
import { buildSitemapXml, requestOrigin } from '../lib/seoRoutes';

export async function getServerSideProps({ req, res }) {
  const origin = requestOrigin(req.headers) || 'https://localhost';
  res.setHeader('Content-Type', 'application/xml; charset=utf-8');
  res.setHeader('Cache-Control', 'public, max-age=3600, stale-while-revalidate=86400');
  res.write(buildSitemapXml(origin));
  res.end();
  return { props: {} };
}

export default function Sitemap() {
  return null;
}
