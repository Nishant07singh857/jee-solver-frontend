# Contributing — JEE Solver Frontend

Thanks for helping. This repo is the Next.js web app; the API lives
in the separate `jee-solver-backend` repository.

## Setup

Prerequisites: Node.js 20+ (CI and the Docker image use Node 22), a
Firebase project (Auth + Firestore), and the backend running locally
or deployed — most AI/coin features need it.

```bash
npm ci                  # exact lockfile install (use this, not npm install)
cp .env.example .env.local   # then fill in your own values
git config core.hooksPath .githooks   # secret-scan pre-commit guard
npm run dev
```

Open <http://localhost:3000>. Environment variables are documented
in the README and `.env.example`. Never commit a filled `.env.local`
or any credential file; `.gitignore` blocks the known shapes, but
that is a safety net, not a licence.

## Before you open a PR

CI (`.github/workflows/ci.yml`) runs these gates; run them locally
first so the PR is green the first time:

```bash
npm test                # node:test suite, incl. secret-scan guard
npm run lint            # ESLint, must be 0 problems
npm run build           # production build, all routes
npm audit --audit-level=high   # must pass; triage, don't silence
```

The Docker job also builds the production image and smoke-tests it.
If you have Docker locally:

```bash
docker build -t jee-solver-frontend .
docker run --rm -p 3000:3000 jee-solver-frontend
```

## Ground rules

- **No fabricated product claims.** Scores, ranks, percentiles,
  user counts and testimonials in the UI/README must be real or
  clearly labelled as not available yet. This project has removed
  invented numbers before; do not reintroduce them.
- **Coins and scores are server-decided.** The client never writes
  coin balances, mock/battle/assessment scores or unlocks. If a
  feature needs a new award, it needs a backend endpoint first.
- **Answer keys stay off the client** for server-scored flows
  (mock, assessment, battle). Do not import question JSON with
  answers into those pages.
- **Secrets:** `NEXT_PUBLIC_*` values are public identifiers baked
  into the bundle. A real secret (service-account key, API secret)
  must never be a build arg, an env var here, or committed.
- Keep changes scoped: one PR, one concern. Dependency majors
  (React, Tailwind, …) go in their own PR with a build + manual
  smoke of login/quiz/battle/mock.

## Dependencies

Dependabot opens weekly grouped minor/patch PRs and individual
major PRs (`.github/dependabot.yml`). GitHub Actions in workflows
are pinned to full commit SHAs with the release in a comment —
keep that style when editing workflows; Dependabot updates the pins.

## Reporting bugs / security issues

Functional bugs: open a GitHub issue with steps to reproduce.
Security vulnerabilities: see [SECURITY.md](SECURITY.md) — do not
open a public issue for those.
