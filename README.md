# Un BookStep — Decoupled High-Security MERN Platform

An Apple-grade, high-security decoupled MERN architecture powering the **Un BookStep** Creator and Mentor Education Platform.

```
unbookstep/
├── client/                     # Frontend Application (Next.js 15, React 19, Tailwind CSS)
│   ├── .env.example            # Distinct Frontend Environment Template
│   ├── .env.local              # Local Frontend Secrets & Public Configs
│   ├── src/                    # Source Directory (Clean Architecture)
│   │   ├── app/                # App Router Routes & Layouts
│   │   ├── components/         # Apple-Design UI System (SF Pro, Frosted Glass)
│   │   ├── lib/                # Client Helpers & Utilities
│   │   └── middleware.ts       # CSP Nonces & Security Headers
│   ├── package.json            # Frontend Dependencies & Scripts
│   └── tsconfig.json           # Client TypeScript Configuration
│
├── server/                     # Backend API Service (Node.js, Express, TypeScript, MongoDB)
│   ├── .env.example            # Distinct Backend Environment Template
│   ├── .env                    # Local Backend Secrets & Database URIs
│   ├── src/                    # Backend Source Architecture
│   │   ├── config/             # DB & Validated Environment (Zod)
│   │   ├── controllers/        # Express Route Controllers (Auth, Mentor, Course)
│   │   ├── middlewares/        # Security Middlewares (JWT RTR, RBAC, Helmet, Zod)
│   │   ├── models/             # MongoDB Mongoose Schemas (User, Mentor, Course)
│   │   ├── routes/             # REST API Routes (/api/v1/...)
│   │   ├── services/           # Token Rotation & Email Notification Services
│   │   └── server.ts           # HTTP Express Application Entry Point
│   ├── package.json            # Backend Dependencies & Scripts
│   └── tsconfig.json           # Server TypeScript Configuration
│
├── package.json                # Root Monorepo Orchestration (Concurrently & Scripts)
└── README.md                   # System Architecture Documentation
```

---

## Quick Start (Concurrent Dual-Server Development)

Both frontend and backend development servers run simultaneously using `concurrently` with formatted, color-coded logging:

```bash
# Run both Client (Port 3000) and Server (Port 5001) concurrently
npm run dev
```

### Dedicated Sub-project Commands

```bash
# Frontend Only (http://localhost:3000)
npm run dev:client
npm run build:client

# Backend Only (http://localhost:5001)
npm run dev:server
npm run build:server

# Build Entire Decoupled Stack
npm run build

# Start Production Cluster Concurrently
npm run start
```

### Tests

```bash
npm test            # server + client
```

The sign-up and mentor-application tests (`server/tests/otp.integration.test.ts`) run against a **real MongoDB on your own machine** and use a temporary database that they delete afterwards. They never touch the database in `server/.env`. If no MongoDB is running locally they skip themselves. Start one with `mongod --dbpath ./server/data/db` and run `npm test` again. To include the account-deletion check, which needs transactions, start it as a replica set (`mongod --replSet rs0`, then `rs.initiate()`) and run `TEST_MONGODB_URI="mongodb://127.0.0.1:27017/unbookstep_test?replicaSet=rs0" npm test`.

In development without SMTP configured, the 6-digit email code is printed in the API terminal (look for `"code":"123456"` next to `signup-otp`) instead of being emailed. Production refuses to start without SMTP.

---

## Distinct Environment Configurations

In accordance with enterprise-grade micro-architecture standards, environment variables for `client` and `server` are strictly isolated:

### 1. Frontend (`client/.env.local`)
- `NEXT_PUBLIC_APP_NAME`: Platform display name (`Un BookStep`)
- `NEXT_PUBLIC_SITE_URL`: Canonical client origin (`http://localhost:3000`)
- `NEXT_PUBLIC_API_URL`: Backend REST API gateway (`http://localhost:5001/api/v1`)

### 2. Backend (`server/.env`)
- `PORT`: HTTP port (`5001`)
- `API_PREFIX`: Gateway prefix (`/api/v1`)
- `CORS_ORIGIN`: Allowed client origin (`http://localhost:3000`)
- `COOKIE_SECRET`: HTTP-only cookie encryption secret
- `JWT_ACCESS_SECRET`: Access token signing key
- `MONGODB_URI`: MongoDB connection string (`mongodb://127.0.0.1:27017/unbookstep`)

---

## Security & Architecture Highlights

1. **Authentication**: Dual HttpOnly cookie session (HS256 access and refresh tokens) with automatic token rotation, family revocation on replay, and CSRF protection.
2. **MongoDB Schemas**: Strict Mongoose schemas with indexed querying for `User`, `Mentor`, `Course`, and `MentorApplication`.
3. **Role-Based Access Control (RBAC)**: Fine-grained permissions matrix (`STUDENT`, `MENTOR`, `ADMIN`).
4. **Apple & MacBook Design System**: Clean typography, refined spacing, frosted glass headers (`backdrop-blur-xl`), accessible contrast, and calm micro-interactions.

## Written tutorials

A course can be a **written tutorial**: no videos, each lesson an article, read page by page like documentation (contents on the left that can be hidden, "On this page" on the right, code with copy buttons, callouts, tables, progress). Authors write lessons in the admin studio with a Markdown editor and live preview, and can keep lessons as drafts. See [docs/WRITTEN_TUTORIALS.md](docs/WRITTEN_TUTORIALS.md).

After deploying this version, give existing lessons a kind, an address and a reading time once:

```bash
npm run migrate:lessons --prefix server            # preview
npm run migrate:lessons --prefix server -- --apply
```
