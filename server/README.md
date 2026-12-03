# Un BookStep — Backend Architecture (Decoupled MERN Service)

Production-grade Express + TypeScript + MongoDB API service powering the Un BookStep creator ecosystem.

---

## 1. Directory Structure

```
backend/
├── src/
│   ├── config/          # Environment variables & MongoDB connection
│   ├── controllers/     # Business logic handlers (Auth, Mentors, Courses)
│   ├── middlewares/     # JWT authentication, RBAC, Zod validation, error handling
│   ├── models/          # MongoDB/Mongoose schemas (User, Mentor, Course, Application)
│   ├── routes/          # Central Express router mounting /api/v1
│   ├── services/        # Token issuance (RTR) & Email delivery service
│   ├── app.ts           # Express configuration & security middleware
│   └── server.ts        # Bootstrap, graceful shutdown & clustering
├── .env.example         # Production & development environment template
├── package.json         # Service dependencies & scripts
└── tsconfig.json        # Strict TypeScript configuration
```

---

## 2. Security Layering

1. **Helmet Protections**: HTTP Strict Transport Security (HSTS), XSS Filter, DNS Prefetch control, Cross-Origin Resource Policy.
2. **Dual-Token Authentication (Defense in Depth)**:
   - 15-minute ephemeral Access Token (JWT).
   - 7-day HttpOnly, SameSite=Lax, Secure Refresh Token.
   - Refresh Token Rotation (RTR) with family revocation on reuse detection.
3. **Role-Based Access Control (RBAC)**:
   - `student`: Track courses, take quizzes, save notes.
   - `mentor`: Manage playlists, curate syllabuses, view learner metrics.
   - `admin`: Review mentor applications, approve/reject, system audit logs.
4. **Resilient Data Layer**: MongoDB connection pool with replica set support for multi-document ACID transactions and automated health probes.

---

## 3. Endpoints Overview

| Method | Endpoint | Access | Purpose |
| :--- | :--- | :--- | :--- |
| `POST` | `/api/v1/auth/register` | Public | Sign-up step 1: validate details and email a 6-digit code (nothing is saved) |
| `POST` | `/api/v1/auth/register/verify` | Public | Sign-up step 2: the code creates the verified account and signs in |
| `POST` | `/api/v1/auth/login` | Public | Account sign in with email and password |
| `POST` | `/api/v1/auth/refresh` | Public (Cookie) | Rotate refresh token and issue new access token |
| `POST` | `/api/v1/auth/logout` | Public | Invalidate refresh token cookie |
| `GET` | `/api/v1/auth/me` | Authenticated | Fetch current user session profile |
| `GET` | `/api/v1/mentors` | Public | List verified creators with student ratings & socials |
| `GET` | `/api/v1/mentors/:slug` | Public | Get single mentor profile and curriculums |
| `POST` | `/api/v1/mentors/apply/code` | Public | Mentor application step 1: validate the form and email a 6-digit code (nothing is saved) |
| `POST` | `/api/v1/mentors/apply` | Public | Mentor application step 2: the form plus the code saves the application |
| `GET` | `/api/v1/mentors/admin/applications` | Admin | Review pending creator applications |
| `POST` | `/api/v1/mentors/admin/applications/:id/approve` | Admin | Approve mentor and dispatch Gmail notification |
| `POST` | `/api/v1/mentors/admin/applications/:id/reject` | Admin | Reject mentor application |
| `GET` | `/api/v1/courses` | Public | Course catalog filtered by format & language |
| `GET` | `/api/v1/courses/:slug` | Public | Course details with lesson syllabus & mentor info |
| `POST` | `/api/v1/courses` | Mentor/Admin | Create new course curriculum |
| `GET` | `/api/v1/health/live` | Public | System liveness probe |
| `GET` | `/api/v1/health/ready` | Public | Database & dependency readiness probe |
