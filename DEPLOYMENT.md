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
environment (or as Docker `--build-arg`s):

- `NEXT_PUBLIC_API_URL=https://<your-backend-domain>/api/v1`
  (must include `/api/v1`; if unset, visitors' browsers call their
  own `localhost:8000` and every API call fails).
- The `NEXT_PUBLIC_FIREBASE_*` web config from Firebase Console →
  Project settings → Your apps, for the **same** Firebase project
  the backend uses.
- Do **not** set `NEXT_PUBLIC_FIREBASE_DEMO_MODE` in production:
  it is a local-dev fake-login switch, ignored in production
  builds and deliberately not a Docker build arg.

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
CSP report-only violations (see `next.config.js`): fix the
allowlist, and once clean, promote the header from
`Content-Security-Policy-Report-Only` to
`Content-Security-Policy`.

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
