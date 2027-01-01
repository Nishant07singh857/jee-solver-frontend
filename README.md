# JEE Solver — Frontend

Next.js web app for JEE (Joint Entrance Examination) preparation:
AI doubt solving, practice quizzes, a mock test, 1v1 battles, a
Hinglish voice mentor, progress tracking, and a coins/rewards store.
It talks to the separate backend repository (`jee-solver-backend`,
FastAPI) and to Firebase (Auth + Firestore) directly for login and
the student's own data.

This README describes what the app actually does today, including
the parts that are limited or not finished yet — see
[Known limitations](#known-limitations).

## What it does

- **AI scope**: AI is used only for the JARVIS voice mentor and
  photo scanning. AI question generation, the AI examiner and AI
  flashcards are closed for students (their old routes show an
  honest closed page). Practice questions load from the reviewed
  question bank database; new questions enter the bank only after
  admin review and approval (`/admin`).
- **Photo doubt solving**: photograph a question and get a
  step-by-step solution (`/solve`, `/photo-ai`).
- **JARVIS voice mentor**: ask by voice, get a short spoken answer
  in Hinglish (browser Web Speech APIs + backend AI).
- **Practice**: question-bank quizzes by subject and set (`/quiz`,
  `/practice`, `/questions`), an offline quiz from bundled questions
  (`/offline-quiz`), formula sheets (`/formulas`), and mistake
  review with spaced repetition (`/revision`).
- **Mock test** (`/mock-test`): NTA-style interface with timer and
  question palette. Questions and scoring are server-side: the
  backend serves the paper without the answer key and scores the
  submission (+4 / −1 / 0), awarding JEE Coins once per attempt and
  once per day. The current bank is **1284 served questions** (Physics 523,
  Chemistry 383, Maths 378 — har syllabus unit ke kam se kam 3;
  622 approved database questions plus the 662-question bundled bank), and
  no percentile is shown because there is no cohort data behind one.
- **1v1 battles** (`/battle`): server-matchmade and server-scored.
  The backend picks 5 questions (answer key never reaches the
  client), enforces a 30-second deadline per question, scores every
  answer, decides the winner and awards coins exactly once
  (win 50 / tie 25 / loss 10). This page only renders the public
  battle document and sends answer indexes. There is no bot and no
  rating system: matchmaking waits for a real player and the
  waiting room expires after 60 seconds.
- **Coins, store, leaderboard, streaks** (`/store`, `/leaderboard`,
  dashboard): balances and unlocks are server-side. Avatar unlocks
  work and are enforced by the backend; **Premium RAG** and
  **Advanced Mock** store items are **Coming Soon** and cannot be
  bought yet.
- **Progress** (`/progress`, `/profile`): accuracy, subject/topic
  breakdowns and weak areas computed from the student's real quiz
  history. AI quiz, NCERT-chapter and offline quiz results are all
  saved to that history (`quizResults`) — written by the server
  only (quiz-submit, or offline-result re-scored from the server
  bank once back online); the client cannot create history rows. The daily goal set in the
  profile is tracked on the dashboard from today's quiz results,
  and the daily streak is the single server-side login streak. No data yet means an explicit empty state, and there is
  no predicted rank/score.
- **Assessment diagnostic** (`/assessment`): a server-scored
  diagnostic on the reviewed question bank — subject-wise breakdown
  and weak topics, no coins (paying for a diagnostic would reward
  gaming the measurement) and no rank/percentile claim, because
  there is no cohort data behind one.

## Tech stack

- Next.js (React), plain CSS / CSS modules, GSAP + Three.js for
  landing/dashboard effects
- Firebase Auth + Firestore (client SDK)
- Backend API over HTTPS with the user's Firebase ID token

## Setup

Prerequisites: Node.js 20+, a Firebase project (Auth + Firestore),
and the backend running (locally or deployed) — most AI/coin
features need it.

```bash
# from this repository's root (there is no frontend/ subfolder here)
npm ci
cp .env.example .env.local      # then fill in your own values
npm run dev
```

Open [http://localhost:3000](http://localhost:3000).

Other scripts: `npm run build` (production build), `npm start`
(serve the build), `npm run lint`.

### Environment variables

Copy `.env.example` to `.env.local` for local development, or set
the same variables in your hosting provider. Never commit a filled
`.env.local`.

| Variable | Required | Purpose |
|---|---|---|
| `NEXT_PUBLIC_API_URL` | in production | Backend API base URL **including `/api/v1`**, e.g. `https://your-backend.example.com/api/v1`. If it is missing, not HTTPS, missing `/api/v1`, or points at localhost, the site still deploys but server features stay honestly unavailable (banner + clear API error) until it is set and redeployed — there is no silent localhost fallback in production. In local dev only, unset falls back to `http://localhost:8000/api/v1`. `NEXT_PUBLIC_ALLOW_LOCAL_API=true` is a local production-build smoke escape hatch; never set it in a deployed build |
| `NEXT_PUBLIC_SENTRY_DSN` | no | Enables lazily-loaded, PII-scrubbed Sentry browser error tracking; unset means off |
| `NEXT_PUBLIC_SENTRY_RELEASE` | no | Release tag sent with Sentry events |
| `NEXT_PUBLIC_SENTRY_ENVIRONMENT` | no | Sentry environment name (defaults to the build mode) |
| `NEXT_PUBLIC_FIREBASE_API_KEY` | yes | Firebase web config (Console → Project settings → Your apps) |
| `NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN` | yes | e.g. `your-project.firebaseapp.com` |
| `NEXT_PUBLIC_FIREBASE_PROJECT_ID` | yes | Your Firebase project id |
| `NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET` | yes | e.g. `your-project.firebasestorage.app` |
| `NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID` | yes | From the same web config |
| `NEXT_PUBLIC_FIREBASE_APP_ID` | yes | From the same web config |
| `NEXT_PUBLIC_FIREBASE_MEASUREMENT_ID` | no | Analytics measurement id |
| `NEXT_PUBLIC_FIREBASE_DEMO_MODE` | local dev only | `true` enables a fake demo login with no Firebase project. Ignored in production builds and deliberately not a Docker build arg — never set it in production |

Use your **own** Firebase project values. The backend must be
configured with the same Firebase project (its Admin credentials)
and must allow this frontend's origin in its `ALLOWED_ORIGINS`, or
API calls will fail CORS/auth.

`NEXT_PUBLIC_*` values are inlined at **build time** — changing
them requires a rebuild/redeploy. See [DEPLOYMENT.md](DEPLOYMENT.md)
for the owner checklist, [CONTRIBUTING.md](CONTRIBUTING.md) for
development gates, and [SECURITY.md](SECURITY.md) for reporting
vulnerabilities.

## Quality gates

CI (`.github/workflows/ci.yml`) runs on every PR and on `main`:
`npm ci`, `npm audit --audit-level=high`, unit tests (`npm test`,
node:test on pure `lib/` helpers — sanitize/config/error-tracking),
ESLint (0 problems), production build, and a Docker image build +
smoke test. CodeQL runs alongside; Dependabot proposes weekly
dependency, GitHub Actions and Docker base-image updates. Error
tracking is env-gated: set `NEXT_PUBLIC_SENTRY_DSN` to enable the
lazily-loaded Sentry browser SDK (PII-scrubbed); unset means off.

## Known limitations

- **Bank 1284 served sawal hai** (har syllabus unit ke kam se kam 3), and there is no
  percentile/rank prediction. Store catalog mein sirf asal
  available items hain.
- **Textbook (RAG) grounding is off** unless the backend deployment
  has a FAISS index built and installed; AI answers then come from
  the model alone.
- Battles need a real second player (no bot, no rating); if nobody
  joins within 60 seconds the waiting room expires.
- The 662-question bundled offline bank ships in this bundle with answers
  (`data/*Questions.json`) for client-scored practice/offline
  modes. **Practice/offline award no coins or any other reward**
  (no coin endpoint is called from those pages), so looking up an
  answer there cannot earn anything. Mock, assessment and battle
  are server-scored and their start responses carry no answer key,
  but the same questions can be looked up in the bundle; a
  server-only question set is future work.
- Voice features depend on browser Web Speech support (best in
  Chrome); some pages are heavy 3D/animation experiences and may be
  slow on low-end devices.

## License

See [LICENSE](LICENSE). JEE and NTA trademarks belong to the
National Testing Agency (NTA); this project is not affiliated with
or endorsed by NTA.
