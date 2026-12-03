# Un BookStep

**Un BookStep** is an open tech learning platform built with **Next.js 15, React 19, Tailwind CSS, Express, TypeScript, MongoDB, and Redis**.

It supports structured video courses, documentation-style written tutorials with saved progress, community discussions, mentor profiles and applications, student study tools, and an authenticated course studio.

```text
unbookstep/
├── client/                         # Next.js 15 App Router frontend
│   ├── .env.example                # Local client environment template
│   ├── .env.production.example     # Production client environment template
│   ├── public/                     # Fonts, icons, and static assets (incl. support QR)
│   ├── src/
│   │   ├── api/                    # Typed browser & SSR API clients
│   │   ├── app/                    # Routes (courses, reader, community, mentor, contribute, admin, auth)
│   │   ├── components/             # UI components, Markdown reader, Course Studio, AI assistant UI
│   │   ├── lib/                    # Course/reader helpers, admin checks, utilities
│   │   └── middleware.ts           # Per-request CSP nonces & stealth 404 gate for /admin
│   └── tests/                      # Frontend unit & layout tests
│
├── server/                         # Express + TypeScript API service
│   ├── .env.example                # Local server environment template
│   ├── .env.production.example     # Production server environment template
│   ├── src/
│   │   ├── config/                 # Zod env validation, MongoDB, Redis, logger, seed helpers
│   │   ├── controllers/            # Request handlers (Auth, Courses, Community, Learning, Mentor, Admin, AI)
│   │   ├── middlewares/            # Auth, CSRF, RBAC + admin IP/email allowlist, rate limits, Zod validation
│   │   ├── models/                 # Mongoose schemas
│   │   ├── routes/                 # Express routes mounted under /api/v1
│   │   ├── services/               # Auth tokens, OTP email, courses, AI integration, moderation
│   │   └── server.ts               # Server bootstrap & graceful shutdown
│   └── tests/                      # Unit & MongoDB integration tests
│
├── docs/                           # Architecture, API, design system, operations & written tutorial docs
├── .github/workflows/ci.yml        # GitHub Actions CI pipeline
└── package.json                    # Monorepo scripts
```

---

## Local Development

Install dependencies at the repository root (`npm ci` / `npm install`), copy `client/.env.example` to `client/.env.local` and `server/.env.example` to `server/.env`, then start both apps:

```bash
# Run frontend (http://localhost:3000) and API (http://localhost:5001) concurrently
npm run dev
```

### Sub-project Commands

```bash
# Client only
npm run dev:client
npm run build:client

# Server only
npm run dev:server
npm run build:server

# Build & start both
npm run build
npm run start

# Lint & tests
npm run lint
npm test
```

### Integration Tests (MongoDB)

The sign-up, refresh-rotation, written-tutorial, and mentor-application tests in `server/tests/` run against a local MongoDB instance using temporary throw-away databases that are dropped automatically afterward (they never touch `server/.env`). If MongoDB is unavailable locally, integration tests skip unless `REQUIRE_MONGODB=true` is set.

```bash
# Local MongoDB with replica set via Docker:
docker compose up -d mongo
npm test
```

In development without SMTP credentials configured, 6-digit email verification codes are logged in the server terminal (`signup-otp`). In production, SMTP is required.

---

## Architecture & Security Highlights

- **Minimalist Design System**: Clean typography, high-contrast light/dark themes, structured layout hierarchy, and uncluttered reading/watching interfaces. See [docs/DESIGN_SYSTEM.md](docs/DESIGN_SYSTEM.md).
- **Session & Auth Security**: Dual HttpOnly cookie JWT sessions (short-lived access tokens + rotating refresh tokens with reuse detection), CSRF validation, email OTP verification, and Google OAuth (plus optional Apple Sign-In support).
- **Admin Isolation**: `/admin` and `/admin/ai` return `404` with `noindex, nofollow, noarchive` and `no-store` headers at the edge and server for unauthenticated or non-admin users, load studio code dynamically only for verified admins, and enforce `ADMIN_EMAILS`, role checks, rate limiting, and optional `ADMIN_ALLOWED_IPS` on the backend.
- **Content Security Policy**: Per-request CSP nonces set in `client/src/middleware.ts`, strict Helmet headers, Zod request validation, and Redis-backed rate limiting (with in-memory fallback).

---

## Written Tutorials & Migration

Courses support both video playlists and multi-page written tutorials with table-of-contents navigation, syntax-highlighted code blocks, callouts, checklists, and reading-time estimates. See [docs/WRITTEN_TUTORIALS.md](docs/WRITTEN_TUTORIALS.md).

When upgrading existing lesson data, preview and apply the lesson migration script once:

```bash
npm run migrate:lessons --prefix server            # preview
npm run migrate:lessons --prefix server -- --apply
```

## Deployment Templates

Production environment keys are documented in [client/.env.production.example](client/.env.production.example) and [server/.env.production.example](server/.env.production.example). Never commit real `.env`, `.env.local`, or `.env.production` secrets.
