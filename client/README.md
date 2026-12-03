# Un BookStep — Frontend (Next.js 15)

Next.js 15 App Router + React 19 + Tailwind CSS frontend for **Un BookStep**, focused on clean typography, high contrast, light/dark themes, and distraction-free learning.

---

## Directory Structure

```text
client/
├── src/
│   ├── api/
│   │   ├── client.ts       # Typed browser API client with CSRF & auto token refresh
│   │   └── server.ts       # SSR fetch helpers for courses, lessons, and community posts
│   ├── app/                # Next.js 15 App Router routes
│   │   ├── about/          # About page
│   │   ├── admin/          # Course Studio & AI authoring assistant (gated behind 404 + RBAC)
│   │   ├── auth/           # Sign-in, OTP verification, password reset & OAuth completion
│   │   ├── community/      # Q&A threads, replies, and member profiles
│   │   ├── contribute/     # Contribution guide, community reviews, and optional UPI support
│   │   ├── courses/        # Course catalog, video lesson player, and written tutorial reader
│   │   ├── mentor/         # Mentor directory, profiles, and mentor application flow
│   │   └── middleware.ts   # Per-request CSP nonces & /admin edge stealth 404 guard
│   └── components/         # UI components, Markdown reader, Course Studio, and auth modals
├── public/                 # Local fonts, SVGs, and static assets
└── tests/                  # Frontend unit, parser, and layout tests
```

---

## Key Capabilities

1. **Course & Tutorial Experience**:
   - Supports video courses alongside multi-page written tutorials with left-hand outline navigation, on-page headings, syntax highlighting, student notes, quizzes, and saved lesson progress.
2. **Authentication & Session Handling**:
   - `src/api/client.ts` attaches CSRF tokens and HttpOnly credentials and refreshes expired access tokens transparently on `401` responses.
3. **Stealth Admin Isolation**:
   - Unauthenticated visitors and non-admin accounts receive HTTP `404` on `/admin` and `/admin/ai` without loading studio bundles or admin metadata.
