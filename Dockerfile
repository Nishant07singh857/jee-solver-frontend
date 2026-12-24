# JEE Solver frontend — Next.js 16 production image (P2, 2026-12-23;
# P3 re-audit: layer-size fixes below).
# Multi-stage: deps -> builder -> runner. Runtime image carries only
# production dependencies, the .next build output and public assets,
# and runs as the unprivileged `node` user.
# Base image is tag-pinned (node:22-alpine) and Dependabot's docker
# ecosystem proposes bumps; digest-pinning is stronger but a digest
# must be taken from a real pull — Docker is unavailable in the dev
# environment where this was prepared, so no digest is guessed here.
# The CI docker job builds, smoke-tests and prints the image size on
# every change; that is the first real proof of this file.
#
# NEXT_PUBLIC_* values are inlined into the client bundle at BUILD time
# by Next.js, so they must be passed as build args, e.g.:
#   docker build \
#     --build-arg NEXT_PUBLIC_API_URL=https://api.example.com/api/v1 \
#     --build-arg NEXT_PUBLIC_FIREBASE_API_KEY=... \
#     ... (see .env.example for the full list) \
#     -t jee-solver-frontend .
# Changing them later requires a rebuild; runtime -e flags have no
# effect on already-built pages. These are public web-app identifiers,
# not server secrets — never pass a real secret as a build arg, it
# would be baked into the image layers and the shipped JS bundle.
#
# Run:  docker run --rm -p 3000:3000 jee-solver-frontend

# ---- Stage 1: install all dependencies (incl. dev, needed to build) ----
FROM node:22-alpine AS deps
WORKDIR /app
COPY package.json package-lock.json ./
# --no-audit/--no-fund: faster, quieter; the audit gate lives in CI
# (npm audit --audit-level=high), not in image builds.
RUN npm ci --no-audit --no-fund

# ---- Stage 2: production build ----
FROM node:22-alpine AS builder
WORKDIR /app
COPY --from=deps /app/node_modules ./node_modules
COPY . .

# Public, build-time configuration (see header). NEXT_PUBLIC_API_URL
# has NO safe default: production builds fail fast without a valid
# HTTPS .../api/v1 value, so pass it as a build arg (CI passes a
# dummy). Other values default empty = feature honestly unavailable.
# NEXT_PUBLIC_FIREBASE_DEMO_MODE is deliberately NOT an arg here: it
# is a local-dev fake-login switch, ignored in production builds,
# and a production image must never be able to enable it.
ARG NEXT_PUBLIC_API_URL=""
ARG NEXT_PUBLIC_FIREBASE_API_KEY=""
ARG NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN=""
ARG NEXT_PUBLIC_FIREBASE_PROJECT_ID=""
ARG NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET=""
ARG NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID=""
ARG NEXT_PUBLIC_FIREBASE_APP_ID=""
ARG NEXT_PUBLIC_FIREBASE_MEASUREMENT_ID=""
ARG NEXT_PUBLIC_SENTRY_DSN=""
ARG NEXT_PUBLIC_SENTRY_RELEASE=""
ARG NEXT_PUBLIC_SENTRY_ENVIRONMENT=""
ENV NEXT_PUBLIC_API_URL=$NEXT_PUBLIC_API_URL \
    NEXT_PUBLIC_FIREBASE_API_KEY=$NEXT_PUBLIC_FIREBASE_API_KEY \
    NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN=$NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN \
    NEXT_PUBLIC_FIREBASE_PROJECT_ID=$NEXT_PUBLIC_FIREBASE_PROJECT_ID \
    NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET=$NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET \
    NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID=$NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID \
    NEXT_PUBLIC_FIREBASE_APP_ID=$NEXT_PUBLIC_FIREBASE_APP_ID \
    NEXT_PUBLIC_FIREBASE_MEASUREMENT_ID=$NEXT_PUBLIC_FIREBASE_MEASUREMENT_ID \
    NEXT_PUBLIC_SENTRY_DSN=$NEXT_PUBLIC_SENTRY_DSN \
    NEXT_PUBLIC_SENTRY_RELEASE=$NEXT_PUBLIC_SENTRY_RELEASE \
    NEXT_PUBLIC_SENTRY_ENVIRONMENT=$NEXT_PUBLIC_SENTRY_ENVIRONMENT \
    NEXT_TELEMETRY_DISABLED=1

# `npm run build` = `next build --webpack` (package.json). next-pwa
# writes the service worker into public/ during this step, which is
# why the runner copies public/ from the builder, not the context.
# .next/cache is the webpack build cache: useless at runtime and
# often the largest part of .next, so it never reaches the runner.
RUN npm run build && rm -rf .next/cache

# ---- Stage 3: production-only dependencies ----
FROM node:22-alpine AS prod-deps
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --omit=dev --no-audit --no-fund && npm cache clean --force

# ---- Stage 4: runtime ----
# Deliberately NOT Next's output:'standalone' yet: it would shrink
# the image further (traced deps only, `node server.js`), but it
# changes how next.config.js/@ducanh2912/next-pwa are loaded at
# runtime and cannot be verified without Docker here. Adopt it only
# with a real build + smoke test of the service worker; the CI
# docker job is where that proof would land.
FROM node:22-alpine AS runner
WORKDIR /app
ENV NODE_ENV=production \
    NEXT_TELEMETRY_DISABLED=1 \
    PORT=3000 \
    HOSTNAME=0.0.0.0

# COPY --chown instead of a later `chown -R /app`: a recursive chown
# rewrites every file into a new layer, roughly doubling the size of
# node_modules + .next in the final image. The stock `node` user
# (uid 1000) owns the app files from the start.
COPY --chown=node:node --from=prod-deps /app/node_modules ./node_modules
COPY --chown=node:node --from=builder /app/.next ./.next
COPY --chown=node:node --from=builder /app/public ./public
COPY --chown=node:node package.json next.config.js ./

# Drop root.
USER node

EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 \
    CMD wget -q -O /dev/null "http://127.0.0.1:${PORT:-3000}/" || exit 1

# Shell form only to expand $PORT (platforms like Cloud Run/Render
# inject it; default 3000). exec keeps next as PID 1 so SIGTERM
# reaches the server (no npm wrapper).
CMD ["sh", "-c", "exec ./node_modules/.bin/next start -H 0.0.0.0 -p ${PORT:-3000}"]
