# API Surface

All endpoints are rooted at `/api/v1`.

| Area | Endpoints |
| --- | --- |
| Health | `GET /health/live`, `GET /health/ready` |
| Authentication | `POST /auth/register` (step 1: validates the details and emails a 6-digit code, saves nothing), `/auth/register/verify` (step 2: the code creates the verified account and signs in), `/login`, `/refresh`, `/logout`, `/forgot-password`, `/reset-password`; `GET /auth/session` (always 200, `user: null` when signed out), `GET /auth/me` (401 when signed out), `GET /auth/providers` (which social sign-ins are configured); OAuth start/callback for Google and Apple |
| Courses | `GET /courses`, `GET /courses/:slug` (the whole course with every lesson's text: used by video lessons), `GET /courses/:slug/outline` (the lessons without their text), `GET /courses/:slug/lessons/:ref` (one written lesson with the lesson before and after it; `ref` is its address, number or id), `GET /courses/:slug/lessons/:lessonId/notes`; mentor/admin course and lesson CRUD, `PUT /courses/:slug/lessons/order` to reorder. See [WRITTEN_TUTORIALS.md](./WRITTEN_TUTORIALS.md) |
| Learning | `GET /learning/resume`, `PUT /learning/lessons/:lessonId/progress`, `PUT /learning/courses/:courseId/syllabus-progress` |
| Community | `GET,POST /posts`, `GET,DELETE /posts/:postId`, `POST /posts/:postId/replies`, `DELETE /replies/:replyId`, `POST /replies/:replyId/accept`, `GET /community/me` (authors can delete their own posts and replies; admins can delete any) |
| Reviews | `GET,POST /reviews` (one review per learner; a new or edited review is hidden until an admin approves it) |
| Mentors | `GET /mentors`, `GET /mentors/:slug`, `POST /mentors/apply/code` (step 1: validates the form and emails a 6-digit code, saves nothing), `POST /mentors/apply` (step 2: the form plus the code saves the application); admin review endpoints |
| Admin | `GET /admin/courses` (dashboard), course and lesson CRUD (`GET /admin/lessons/:lessonId` returns the full lesson with notes; the dashboard list omits them), `GET /admin/reviews?status=pending\|published\|all`, `PATCH,DELETE /admin/reviews/:reviewId`, `PATCH /admin/posts/:postId` (pin/lock), `DELETE /admin/posts/:postId`, `DELETE /admin/replies/:replyId`; `PUT /admin/courses/:courseId/lessons/order` puts the lessons in the order given (all of them) and renumbers them, rewriting syllabus links to follow |
| Student AI | authenticated thread, chat, notes, feedback, quiz, and quiz-attempt endpoints |
| Admin AI | authenticated admin context, conversations, drafts, publication, and deck endpoints |

Endpoint details live beside their route validators and are exercised by API integration tests. Any new endpoint must declare a validator, authentication/authorization policy, response type, and error cases.

## Session cookies

| Cookie | Purpose | Readable by JavaScript |
| --- | --- | --- |
| `accessToken` | 15-minute access token | No (HttpOnly) |
| `refreshToken` | Rotating refresh token (days) | No (HttpOnly) |
| `csrfToken` | CSRF double-submit value | Yes (also returned by `GET /auth/csrf`) |
| `ub_session` | Hint that a refresh token exists, so the browser can renew the session on page load. Holds no secret | Yes |

## Email codes (sign-up and mentor applications)

An email address is proven with a 6-digit code **before anything about the person is stored**.

- `POST /auth/register` and `POST /mentors/apply/code` validate the whole form and email a code. The only record written is a short-lived `EmailOtp` (a keyed hash of the code, never the code), so a bot that never reads the inbox cannot add a user or an application.
- `POST /auth/register/verify` and `POST /mentors/apply` take the same details again plus `code`. A correct code is used up; a wrong one counts as an attempt.
- The answer to step 1 is the same whether or not the address already has an account. An existing account gets an "you already have an account" email instead of a code, so the API cannot be used to find out who is registered.
- Failures: `400 INVALID_OTP` (wrong, expired, used, or locked: all look the same), `429 OTP_COOLDOWN` / `429 OTP_LIMIT` (with `error.retryAfterSeconds` and a `Retry-After` header), `422` for a temporary-inbox address, `409 ACCOUNT_EXISTS` / `APPLICATION_EXISTS` / `APPLICATION_ALREADY_APPROVED` (only ever shown to someone who proved they own the address).
- Limits (all overridable in `server/.env`, see `.env.example`): a code works 10 minutes; 5 wrong tries throw it away; 60 seconds between codes for one address; 5 codes per address per hour; 60 codes per IP per hour; 150 code attempts per IP per 15 minutes.
- Each form has a hidden "honeypot" field named `website`. If it is filled in (only a bot does), the request looks successful but nothing is sent or saved.
- Throw-away mailbox providers (mailinator, yopmail, and so on) are refused. Add more with `BLOCKED_EMAIL_DOMAINS`.
