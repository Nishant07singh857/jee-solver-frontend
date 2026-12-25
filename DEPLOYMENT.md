# Deployment checklist — JEE Solver Frontend (owner steps)

Everything in this file needs the project owner's accounts
(Firebase Console, GitHub settings, hosting provider). The backend
has its own checklist in its repo (`DEPLOYMENT.md`) — its first two
items (revoke the old Firebase Admin key, deploy Firestore rules)
are urgent and come before any launch announcement.

## 1. Build-time environment (the part that bites)

`NEXT_PUBLIC_*` values are inlined into the JS bundle **at build
time**. Changing them on a running deployment does nothing; you
must rebuild/redeploy. Set them in the hosting provider's build
environment (or as Docker `--build-arg`s). Every variable the code
reads (verified against `lib/` and `next.config.js`;
`.env.example` mirrors this list):

| Variable | Required | Secret? | Where it is set | Test vs live |
|---|---|---|---|---|
| `NEXT_PUBLIC_API_URL` | in production | no | build env / Docker build arg | test backend URL in test build; live `https://<backend>/api/v1` in live build. When it is missing, non-HTTPS, missing `/api/v1`, or localhost, the site still deploys but server features stay honestly unavailable (banner + clear API error) until it is set and redeployed. `NEXT_PUBLIC_ALLOW_LOCAL_API=true` exists only for local production-build smoke tests — never set it in a deployed build |
| `NEXT_PUBLIC_FIREBASE_API_KEY` | yes | no — public web identifier | build env / build arg | the Firebase project for that environment; test build must use the test project, never live |
| `NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN` | yes | no | build env / build arg | same project rule; also feeds the CSP connect-src allowlist |
| `NEXT_PUBLIC_FIREBASE_PROJECT_ID` | yes | no | build env / build arg | same project rule |
| `NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET` | yes (config completeness; Storage is not used by the code) | no | build env / build arg | same project rule |
| `NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID` | yes | no | build env / build arg | same project rule |
| `NEXT_PUBLIC_FIREBASE_APP_ID` | yes | no | build env / build arg | same project rule |
| `NEXT_PUBLIC_FIREBASE_MEASUREMENT_ID` | no | no | build env / build arg | separate analytics property per environment, or leave unset in test |
| `NEXT_PUBLIC_SENTRY_DSN` | no (off when unset) | treat as secret-ish; it ships in the bundle by design | build env / Docker build arg | separate Sentry environment per deploy; the Dockerfile declares this build arg |
| `NEXT_PUBLIC_SENTRY_RELEASE` | no | no | build env / Docker build arg | release tag for Sentry events |
| `NEXT_PUBLIC_SENTRY_ENVIRONMENT` | no | no | build env / Docker build arg | Sentry environment name |
| `NEXT_PUBLIC_FIREBASE_DEMO_MODE` | local dev only | no | `.env.local` only | **never set in any deployed build** — fake-login switch, ignored in production builds and deliberately not a Docker build arg |

There is no test/live payment mode to configure: coins are earned
in-app, never bought, and no payment provider exists in either
repo. A test deployment is a separate build pointed at a test
backend + test Firebase project.

These are public identifiers, not secrets — but a real secret must
never be added as a `NEXT_PUBLIC_*` variable or build arg, because
it would ship in the bundle to every visitor.

## 2. Backend pairing

- The backend's `ALLOWED_ORIGINS` must list this frontend's exact
  production origin (https), or API calls fail CORS.
- The backend must be deployed with `APP_ENV=production` and its
  own checklist completed (key revocation, Firestore rules, env,
  Redis before scaling).

## 3. Deploy + smoke test

Either run the Docker image (`Dockerfile`; build args per §1,
`$PORT` honoured at runtime, non-root, health-checks `/`) or
`npm ci && npm run build && npm start` on your platform.

First-deploy smoke (real account, production build): landing →
signup/login → dashboard (real coin balance) → quiz → mock
start/submit (coins once) → assessment diagnostic → store
catalog/purchase/avatar → battle matchmake → photo solver →
voice mentor. Also check the browser console on each route for
CSP violations (the header is enforcing — see `next.config.js`):
fix the allowlist if a legitimate resource is blocked. Note
`unsafe-inline` still remains for script/style pending nonce
plumbing; verify on the real domain before tightening further.

## 4. GitHub repository settings (owner, one-time)

- **Branch protection on `main`:** require a pull request before
  merging; require status checks to pass (CI `build` + `docker`,
  and CodeQL once it has run); require branches to be up to date;
  block force pushes and branch deletion.
- **Dependabot:** enable alerts + security updates (Settings →
  Code security). Version-update PRs are already configured in
  `.github/dependabot.yml`.
- **Secret scanning + push protection:** enable both (Settings →
  Code security).
- **Private vulnerability reporting:** enable it so SECURITY.md's
  reporting path works.
- **Code scanning:** this repo ships `.github/workflows/codeql.yml`;
  do not also enable default setup, or scans will duplicate.
- **First CI run:** `npm audit --audit-level=high` could not be run
  in the environment where this was prepared (its registry proxy
  blocks the audit endpoint with 403). The first GitHub Actions run
  is the first real audit — if it goes red, triage the findings;
  do not silence the step.

## 5. Monitoring after launch

Uptime checks, log search/retention, Sentry alert setup, storage
state and scaling order are documented as runbooks in the backend
repo's `DEPLOYMENT.md` §9 (they cover both sides). Frontend-specific
reminders: monitor this site's root URL as well as the backend
`/api/v1/health`; frontend errors only reach Sentry if
`NEXT_PUBLIC_SENTRY_DSN` was present at build time (§1); and after
each deploy, watch for CSP violations in the browser
console after each deploy (§3).
