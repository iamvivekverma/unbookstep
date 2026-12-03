# Un BookStep Target Architecture

## Scope and boundary

Un BookStep is a course-delivery and creator platform. It provides public course and mentor discovery, authenticated learner progress, community discussions, reviews, mentor applications, a creator/admin studio, and student/admin AI-assisted workflows.

The system is a two-application TypeScript monorepo:

```
client/                         server/
  Next.js App Router              Express REST API
  React + Tailwind                MongoDB + Mongoose
  React Hook Form + Zod           Zod validation
  TanStack Query                  business/domain services
  presentation and browser state  security/auth/data ownership
```

Next.js is responsible only for rendering and browser interaction. It must not contain API route handlers, database access, secrets used by application services, authentication authority, or business workflows. The browser communicates with Express at `/api/v1` through a typed API client.

## Request and authentication flow

1. A browser registers/signs in through the Express auth API. Email/password is supported alongside Google and Apple OpenID Connect sign-in.
2. The API sets signed, `HttpOnly`, `Secure` (production), `SameSite=Lax` cookies for both the access token and refresh token, accompanied by a double-submit CSRF cookie.
3. The client relies on browser credential cookies with single-flight refresh on `401` or token expiration.
4. Every state-changing request sends the CSRF token returned by the API in the `X-CSRF-Token` header. The API verifies the CSRF cookie/token pair before processing it.
5. The API authenticates the access token from the cookie, loads current account status/role where authorization matters, and applies ownership checks in the domain service.
6. Refresh tokens are stored only as hashes. Rotation revokes the former token, detects replay, and invalidates the whole token family when replay is found.

OAuth code exchange and provider token verification are performed in the backend. Google and Apple provider configuration is optional at runtime; the sign-in choices are not enabled until their server-side credentials are configured.

## Backend module structure

```
server/src/
  config/          environment, database, logger
  constants/       roles, permissions, API constants
  controllers/     HTTP adaptation only
  middlewares/     auth, authorization, validation, CSRF, rate limits, errors
  models/          Mongoose schemas and indexes
  repositories/    focused persistence queries where reuse is useful
  routes/          versioned REST routes
  services/        domain workflows and external providers
  validators/      Zod DTO schemas
  utils/           errors, API responses, pagination, crypto helpers
  types/           Express and shared backend declarations
```

Controllers parse validated input and return a standard envelope. Services own business rules, authorization/ownership decisions, and transactions. Models enforce durable storage constraints. Repositories are used only for multi-query/persistence logic; they are not a blanket wrapper around Mongoose.

## API contract

All endpoints are prefixed with `/api/v1`. Successful JSON responses use:

```json
{ "ok": true, "data": { } }
```

Paginated results include `data.items` and `meta` with `page`, `limit`, `total`, and `totalPages`. Errors use:

```json
{ "ok": false, "error": { "code": "VALIDATION_ERROR", "message": "...", "fields": [] } }
```

Public endpoints cover health, course/lesson discovery, mentor discovery, community reads, and published reviews. Authenticated endpoints cover identity, progress, syllabus state, personal notes, community writes, reviews, and student AI. Mentor endpoints are constrained to a mentor's owned profile/course records. Admin endpoints require the admin role and write audit records.

## Data model and relationships

MongoDB uses ObjectIds internally and stores old SQLite IDs in `legacyId` during migration.

```
User 1--* RefreshToken
User 1--* OAuthIdentity
User 1--1 Mentor (optional)
Mentor 1--* Course
Course 1--* Lesson
User *--* Lesson through LearningProgress
User *--* Course through SyllabusProgress
User 1--* Post; Post 1--* Reply; User 1--* Reply
User 1--* Review
User 1--* StudentNote / StudentAiMessage / StudentQuizAttempt
Admin User 1--* AdminAuditLog / AiConversation / AiDraft
```

Indexes are placed on unique identities (`email`, provider subject, public slugs), foreign-key access paths, primary feed sorting paths, active refresh tokens, and all uniqueness pairs such as `(userId, lessonId)` for learning progress.

## Security architecture

- Strict, environment-derived CORS allowlist; credentials are never accepted for arbitrary origins.
- Helmet headers, a client-side nonce CSP, body-size limits, structured request logging, and production-safe error responses.
- Zod allowlists every params/query/body DTO. Unknown writable fields are stripped/rejected. Mongo filters are constructed from validated scalar values only; no user object is passed into a query.
- Rate limits protect authentication, password reset, public write, and AI endpoints. A shared store is required in production so limits work across instances.
- Access control is server-side: role middleware is followed by service-level ownership checks (course owner, post owner, message owner, and so on) to prevent IDOR.
- Passwords use Argon2id. Secrets have no development defaults in production. Reset tokens are random, single-use, hashed at rest, and time-limited. Email addresses are proven with a 6-digit code (a keyed hash is stored, with a cooldown, an hourly cap and a wrong-guess limit) **before** a user or a mentor application is stored, so unverified sign-ups cannot fill the database. See `docs/API.md`, "Email codes".
- `mongoose` runs with `sanitizeFilter`, so any query operator written in our own code must be wrapped with `op()` from `server/src/utils/mongo.ts`, for example `{ createdAt: op({ $gt: date }) }`. Without it the query fails as "not found". `server/tests/mongo-operators.test.ts` fails the build if one is forgotten.
- Logs use request IDs and omit authorization headers, cookies, passwords, tokens, and provider claims. Error stack traces never reach production responses.

## Reliability and operations

`GET /api/v1/health/live` checks process liveness. `GET /api/v1/health/ready` checks database readiness. The API begins graceful shutdown on `SIGTERM`/`SIGINT`: it stops accepting new connections, closes HTTP connections, and then disconnects MongoDB.

Deploy the client and API as independently scalable services behind HTTPS. Use a managed MongoDB replica set (Atlas or equivalent), a managed Redis-compatible store for distributed rate limits/session-related ephemeral state, a transactional email provider, and centralized structured logs/error monitoring. Set `CLIENT_ORIGIN`, API public URL, cookie domain, and provider callback URLs per environment.
