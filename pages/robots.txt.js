// pages/robots.txt.js — public page allow, protected disallow (L-4).
import { buildRobotsTxt, requestOrigin } from '../lib/seoRoutes';

export async function getServerSideProps({ req, res }) {
  const origin = requestOrigin(req.headers);
  res.setHeader('Content-Type', 'text/plain; charset=utf-8');
  res.setHeader('Cache-Control', 'public, max-age=3600, stale-while-revalidate=86400');
  res.write(buildRobotsTxt(origin));
  res.end();
  return { props: {} };
}

export default function Robots() {
  return null;
}
