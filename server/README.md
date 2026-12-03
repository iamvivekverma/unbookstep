# Un BookStep — Backend API

Express + TypeScript + MongoDB + Redis API service powering **Un BookStep**.

---

## Directory Structure

```text
server/
├── src/
│   ├── config/                 # Zod env validation, MongoDB, Redis, Pino logger & seeding
│   ├── controllers/            # Request handlers (Auth, Courses, Community, Learning, Mentor, Admin, AI)
│   ├── middlewares/            # Auth, CSRF, RBAC + admin guards, rate limiting, Zod validation, errors
│   ├── models/                 # Mongoose schemas (User, Mentor, Course, Lesson, Community, AI, Reviews, etc.)
│   ├── routes/                 # Central Express router mounted at /api/v1
│   ├── services/               # Token rotation (RTR), email OTPs, courses, retrieval & LLM providers
│   ├── scripts/                # Seed, lesson migration, sample-data audit & session revocation scripts
│   ├── app.ts                  # Express app, Helmet, CORS & middleware pipeline
│   └── server.ts               # Server startup & graceful shutdown
├── .env.example                # Local development environment template
├── .env.production.example     # Production environment template
├── package.json                # Dependencies & scripts
└── tsconfig.json               # TypeScript configuration
```

---

## Security Layers

1. **HTTP Security Headers**: Helmet configuration, strict origin allowlists (`CORS_ORIGINS`), and cache/robots controls on sensitive endpoints.
2. **Dual-Token Authentication**:
   - Short-lived JWT access tokens + 7-day `HttpOnly`, `SameSite=Lax` refresh cookies (`Secure` in production).
   - Refresh Token Rotation (RTR) with token-family revocation on replay detection and CSRF verification for browser mutations.
3. **Role-Based & Admin Access Control**:
   - Roles: `student`, `mentor`, `admin`.
   - `requireAdminAccess` enforces valid session, `admin` role, `ADMIN_EMAILS` allowlist membership, optional `ADMIN_ALLOWED_IPS`, and `adminRateLimit`.
4. **Data & Rate Limiting**:
   - MongoDB via Mongoose (replica set transactions supported for account deletion) and Redis-backed `express-rate-limit` stores with automatic in-memory fallback.

---

## Key Endpoints (`/api/v1`)

| Method | Endpoint | Access | Purpose |
| :--- | :--- | :--- | :--- |
| `POST` | `/auth/register` | Public | Sign-up step 1: validate input and email a 6-digit verification code |
| `POST` | `/auth/register/verify` | Public | Sign-up step 2: verify code, create account, and sign in |
| `POST` | `/auth/login` | Public | Sign in with email and password |
| `POST` | `/auth/refresh` | Public (Cookie) | Rotate refresh token and issue a fresh access token |
| `POST` | `/auth/logout` | Public | Revoke session and clear cookies |
| `GET` | `/auth/me` | Authenticated | Current user profile and admin flag (`no-store`) |
| `GET` | `/mentors` | Public | List active mentors and profiles |
| `POST` | `/mentors/apply/code` | Public | Mentor application step 1: send 6-digit verification code |
| `POST` | `/mentors/apply` | Public | Mentor application step 2: verify code and submit application |
| `GET` | `/mentors/admin/applications` | Admin | List mentor applications |
| `POST` | `/mentors/admin/applications/:id/approve` | Admin | Approve mentor application |
| `POST` | `/mentors/admin/applications/:id/reject` | Admin | Reject mentor application |
| `GET` | `/courses` | Public | Course catalog with format and language filtering |
| `GET` | `/courses/:slug` | Public | Course details, syllabus, lessons, and mentor info |
| `GET` | `/admin/courses` | Admin | Studio course listing and platform overview |
| `GET` | `/health/live` | Public | Process liveness probe |
| `GET` | `/health/ready` | Public | MongoDB connection readiness probe |
