# Security Policy — JEE Solver Frontend

## Reporting a vulnerability

Please report security issues **privately**, not as a public issue:

- Preferred: GitHub **private vulnerability reporting** for this
  repository (Security tab → "Report a vulnerability"). If that
  option is not visible, the repository owner has not enabled it
  yet — in that case, contact the owner through the GitHub profile
  that owns this repo and ask for a private channel, without
  posting exploit details publicly.

Include what you found, where (file/route), and how to reproduce
it. Please do not access, modify or exfiltrate other students'
data while testing, and do not run denial-of-service or
quota-exhaustion tests against the live AI endpoints.

There is no bug-bounty programme and no guaranteed response time;
reports are handled on a best-effort basis. Coordinated disclosure
is appreciated: give the owner a reasonable chance to fix before
publishing details.

## What this app does to stay safe (summary)

- Login is Firebase Auth; API calls carry the user's Firebase ID
  token and the backend derives the uid from it.
- Coin balances, mock/assessment/battle scores and store unlocks
  are decided by the backend, never written by this client.
- AI-generated HTML is sanitised (DOMPurify) before rendering.
- Security headers are set in `next.config.js`; the CSP is
  **enforcing** (not report-only). Production `script-src` has no
  `unsafe-eval`; `unsafe-inline` remains for script/style because
  the pages router has no nonce plumbing yet — removing it is
  tracked future work and must be verified on the real domain.
- `NEXT_PUBLIC_*` values are public web identifiers, not secrets.
  No server secret belongs in this repo or its build.
- CI runs lint, build, `npm audit --audit-level=high`, a Docker
  build + smoke test, and CodeQL; Dependabot proposes dependency
  and GitHub Actions updates weekly.

## Known limitations (honest list)

- The 29-question practice bank ships in this bundle with answers
  for client-scored practice/offline modes. Server-scored mock,
  assessment and battle never send the answer key, but the same
  questions can be looked up in the bundle. A server-only question
  set is future work (see README "Known limitations").
- A local-dev demo-login switch exists
  (`NEXT_PUBLIC_FIREBASE_DEMO_MODE`); it is ignored in production
  builds and is not a Docker build arg.

## OWASP Top 10 (2021) mapping — where this app stands

Short, honest mapping; the backend repo's SECURITY.md carries the
API-side rows in full.

| # | Category | State in this codebase |
|---|---|---|
| A01 | Broken access control | Auth guard on protected pages; the real boundary is backend token checks + Firestore rules (owner deploys them — backend DEPLOYMENT §2). Hiding UI is never treated as protection. |
| A02 | Cryptographic failures | No secrets in this repo/bundle; `NEXT_PUBLIC_*` values are public identifiers. HSTS header set; tokens are Firebase-issued and sent only to the configured API origin. |
| A03 | Injection / XSS | AI-generated HTML sanitised with DOMPurify before rendering (`lib/sanitize.js`); React escapes by default elsewhere. CSP is enforcing; `unsafe-eval` is removed in production, `unsafe-inline` remains pending nonce plumbing and real-domain verification, so this row is partial. |
| A04 | Insecure design | Client decides no coins/scores/unlocks; practice/offline modes award nothing, so bundled answers cannot earn rewards. Known limit: server-scored questions can be looked up in the bundle until a server-only set exists. |
| A05 | Security misconfiguration | Security headers in `next.config.js` (nosniff, frame denial, referrer policy, Permissions-Policy limiting camera/mic to this origin); `poweredByHeader` off; demo-login switch ignored in production and not a Docker build arg. **Owner:** correct build-time env per DEPLOYMENT §1. |
| A06 | Vulnerable components | Lockfile installs (`npm ci`); CI `npm audit --audit-level=high` blocking; CodeQL; Dependabot weekly. First real audit result comes from the first CI run (DEPLOYMENT §4). |
| A07 | Auth failures | Firebase Auth only; missing config shows an honest unavailable state instead of a fake session; API calls carry fresh ID tokens. |
| A08 | Software/data integrity | CI actions pinned; Docker image built/smoke-tested in CI; PWA service worker updates with `skipWaiting` — keep API compatibility across a release or two for cached shells. |
| A09 | Logging/monitoring failures | Env-gated, lazily loaded, PII-scrubbed Sentry; global ErrorBoundary with honest error states. **Owner:** DSN must be present at build time and alerts configured — backend DEPLOYMENT §9.3 (note the Docker build-arg gap in DEPLOYMENT §1). |
| A10 | SSRF | Not applicable client-side: the browser calls only the configured API/Firebase origins; no user-supplied URL is fetched by a server on the user's behalf. |
