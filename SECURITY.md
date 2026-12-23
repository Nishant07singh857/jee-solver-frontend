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
- Security headers are set in `next.config.js` (CSP is currently
  report-only while its allowlist is being verified in production;
  see the comment there for the promotion path).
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
