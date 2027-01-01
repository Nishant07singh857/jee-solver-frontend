# Architecture — JEE Solver Frontend

This document describes the app as the code in this repository
actually implements it today. The backend is a separate repository
(`jee-solver-backend`, FastAPI) with its own `ARCHITECTURE.md`,
which covers the whole system; this file covers the browser side
and where the trust boundary sits.

## The system in five boxes

```
┌────────────────────┐   HTTPS + Firebase ID token   ┌────────────────────┐
│ 1. Browser (PWA)   │ ─────────────────────────────▶│ 2. FastAPI backend │
│ Next.js pages app  │   AI, coins, scores, store    │ (separate repo)    │
│ THIS REPO          │◀───────────────────────────── │ decides everything │
└─────────┬──────────┘        JSON, no answer keys   └──┬───────┬──────┬──┘
          │ Firebase client SDK                        │       │      │
          │ (Auth + own-data Firestore)                │       │      │
          ▼                                            ▼       ▼      ▼
┌────────────────────┐                     ┌────────────┐ ┌────────┐ ┌─────────┐
│ 3. Firebase        │◀── Admin SDK ───────│ 3. (same)  │ │4. AI   │ │5. Redis │
│ Auth + Firestore   │   (bypasses rules)  │ Firestore  │ │Nemotron│ │optional │
│ rules = client     │                     │            │ │Groq    │ │rate-    │
│ boundary           │                     └────────────┘ │fallback│ │limit    │
└────────────────────┘                                    └────────┘ └─────────┘
```

1. **This app** — Next.js (pages router, React 18) served by
   `next start` or the Docker image, installable as a PWA
   (`@ducanh2912/next-pwa`, service worker generated at build).
   It renders, collects input, and holds **no authority**: it
   cannot mint coins, decide a score, or unlock a store item.
2. **Backend API** — every AI call, coin movement, mock/assessment/
   battle score and store purchase goes here with the user's
   Firebase ID token attached (`lib/apiAuth.js`). Responses never
   contain answer keys for server-scored modes.
3. **Firebase Auth + Firestore (client SDK)** — login, and direct
   reads/writes of the student's *own* non-economy data
   (`quizResults`, `mistakeBank`, `userProgress`, `userBookmarks`,
   own `users/{uid}` profile fields) under `firestore.rules` in the
   backend repo. If the rules are not deployed, this boundary does
   not exist yet — that is an owner step, see DEPLOYMENT.md.
4. **AI providers** — reached only through the backend; no AI key
   exists in this repo or bundle. Voice input/output uses the
   browser's Web Speech APIs, so it depends on browser support
   (best in Chrome) and sends text, not audio files, to the API.
5. **Redis** — backend-side rate-limit store; invisible here except
   as HTTP 429s the UI must surface honestly.

There is no server-side rendering of personalised data, no API
routes in this repo, no payment UI (coins are earned, not bought),
and no file storage: photos are sent to the backend for processing
and are not uploaded to Firebase Storage (the `storageBucket`
config value is part of the standard Firebase web config; nothing
in the code calls Storage).

## Data flow (the paths that matter)

**Login.** Firebase Auth in the browser (`lib/firebase.js`, config
from `NEXT_PUBLIC_FIREBASE_*` build-time env). If the config is
missing, `auth`/`db` are `null` and pages show an honest
"sign-in unavailable" state instead of crashing. A demo-login
switch (`NEXT_PUBLIC_FIREBASE_DEMO_MODE`) exists for local dev
only: ignored in production builds and deliberately not a Docker
build arg. Protected pages use `lib/useAuthGuard.js`.

**AI features** (`/solve`, `/photo-ai`,
`/examiner`, voice mentor, AI quiz): page → `lib/apiAuth.js`
attaches a fresh ID token → backend → model → answer rendered
after DOMPurify sanitisation (`lib/sanitize.js`). AI HTML is never
injected raw.

**Practice / offline quiz** are client-scored from the
662-question bundled offline bank (`data/*Questions.json`, answers included;
the full served bank is 1284 questions including 622 approved
database questions) and
award **no coins or rewards**. History is still server-written:
the client sends only bank ids + selected indexes to
`POST /questions/offline-result`, which re-scores against the
server bank and writes `quizResults` (client create is denied by
Firestore rules, so history cannot be forged) — that is why shipping the answers
is acceptable, and also why the same questions being look-up-able
for mock/assessment/battle is a known limitation until a
server-only question set exists (README "Known limitations").

**Mock / assessment / battle** are server-scored: the start call
returns questions without keys, the submit/answer calls send only
chosen indexes, and the result (score, coins) comes back from the
server. Battle renders the public `battles/{id}` Firestore
document (participant read-only under rules) and sends answers to
the API; deadlines and the winner are decided server-side.

**Progress** reads the student's real history (backend analytics
endpoints + own Firestore docs). No data means an explicit empty
state; there is no predicted rank anywhere in the UI.

## What breaks first at 10× traffic

1. **Backend AI quota/cost and the single backend worker** — from
   the browser this looks like slow AI answers and 429s, not like a
   frontend outage. See the backend `ARCHITECTURE.md` for the full
   order; the frontend's job is honest loading/error states
   (`components/PageStates.js`, `components/ErrorBoundary.js`),
   which exist so a backend limit never looks like a frozen page.
2. **Low-end device performance.** Landing/dashboard carry GSAP +
   Three.js and charts carry recharts; they are lazy-loaded and
   route-split, but 10× traffic in this market means more low-end
   Android phones, where bundle weight and animation cost bite
   before server capacity does. Watch real-device timings, not just
   build output sizes.
3. **Firestore client reads.** Pages that read own-data collections
   directly scale with students × reads; rules keep it safe, the
   Firebase bill is the limit. The fix when it bites is fewer,
   aggregated reads (backend endpoints already aggregate progress).
4. **PWA cache staleness after deploys.** The service worker
   (`skipWaiting`) updates aggressively; a bad deploy can still
   leave some students on a cached shell calling a newer API.
   Keep API responses backward-compatible within a release or two.

## Why each tool is here

| Tool | Why this one |
|---|---|
| Next.js (pages router) | File-based routes for ~28 pages, image optimisation, security headers in `next.config.js`; pages router because that is what the app was built on — no App Router migration has been done. |
| React 18 | Pinned by the current dependency set; React 19 is a Dependabot-PR decision, not yet taken. |
| Firebase client SDK | Auth + direct own-data Firestore; the same project the backend verifies tokens against. |
| Axios | API calls with token attachment centralised in `lib/apiAuth.js`. |
| DOMPurify | AI-generated HTML is untrusted; sanitise before render, always (`lib/sanitize.js`). |
| CSS modules + plain CSS | Mixed by history: `styles/globals.css`, `styles/landing.module.css`, `styles/Dashboard.module.css` and styled-jsx blocks. One system would be cleaner; that cleanup has not been done. |
| GSAP + Three.js + lenis | Landing/dashboard motion and 3D; lazy-loaded so quiz/mock pages do not pay for them. |
| recharts | Progress charts, dynamically imported. |
| lucide-react | Icon set (replaced a full Font Awesome load). |
| @ducanh2912/next-pwa | Maintained fork of next-pwa; offline shell + installability. |
| Sentry browser SDK (optional) | Env-gated via `NEXT_PUBLIC_SENTRY_DSN`, lazily loaded, PII-scrubbed; unset = no chunk, no network call. Note: the Docker build must pass it as a build arg to take effect — see DEPLOYMENT.md. |
| sharp | Next.js image optimisation in the production image. |

## Folder structure

```
pages/          One file per route (~28): landing, login/signup,
                dashboard, solve/photo-ai, examiner,
                quiz/practice/offline-quiz/questions, mock-test/
                mock-results, assessment, battle, leaderboard,
                store, progress/profile, revision(-shorts),
                formulas, wellness, ncert-mock, 404/500.
components/     Shared UI: DashboardLayout, QuestionForm/List,
                AIQuestionGenerator, PhotoUploadSolver, VoiceMentor,
                ProgressCharts/ResultsPie, ErrorBoundary, PageStates
                (honest loading/empty/error), cosmicfocus (3D).
lib/            firebase.js (env-only config, null-safe, demo switch),
                apiAuth.js (token-attached API calls), config.js
                (API base URL), sanitize.js (DOMPurify), useAuthGuard,
                useUnlocks, errorTracking.js (env-gated Sentry).
data/           Bundled 662-question offline bank (with answers;
                practice/offline only, no rewards).
public/         manifest.json, icons, hero image; service worker is
                generated here at build time.
styles/         globals.css, landing.module.css, Dashboard.module.css.
tests/          node:test unit tests for pure lib/ helpers.
next.config.js  PWA wrapper (small precache; authenticated pages
                runtime-cached after visit, caches cleared on
                logout), enforcing CSP, image formats.
Dockerfile      Multi-stage production image; NEXT_PUBLIC_* are
                build args — see its header and DEPLOYMENT.md.
.github/        CI (audit, tests, lint, build, Docker smoke),
                CodeQL, Dependabot.
```

## Invariants worth not breaking

- No secret ever goes in a `NEXT_PUBLIC_*` variable: it ships in
  the bundle to every visitor.
- Coins, scores and unlocks are displayed from server responses,
  never computed or written by this client.
- AI HTML is sanitised before rendering; model output is untrusted.
- Missing config or a failed call shows an honest state — never
  fabricated data, never a silent spinner.
