# Un BookStep — Frontend Client (Apple-Grade Next.js 15)

High-performance, edge-rendered Next.js 15 App Router client engineered with pure Apple and MacBook aesthetic standards.

---

## 1. Directory Structure

```
frontend/
├── src/
│   └── api/client.ts    # Resilient typed API client with auto-refresh
├── app/                 # Next.js 15 App Router pages & server components
│   ├── (auth)/          # Dual sign in (Student vs Mentor)
│   ├── about/           # The Un BookStep story & vision
│   ├── mentor/          # Mentors directory, student ratings & creator application
│   ├── courses/         # Course catalog & interactive lesson player
│   └── admin/           # Course Studio & mentor application review
├── components/          # Apple-grade UI components (Navbar, Modals, Syllabus)
└── public/              # Optimized static media & fonts
```

---

## 2. Key UX & System Architecture Highlights

1. **Apple-Grade Navigation**:
   - Frosted glass flyout with pure SF Pro typography and hierarchical columns.
   - Dual-workspace authentication modal: **Sign in as Student** vs **Sign in as Mentor**.
2. **Creator & Mentor Network**:
   - Directory showcasing verified engineering creators with live student ratings, YouTube reach, and connecting social links.
   - Course detail pages featuring instructor profiles and ratings right alongside lesson notes.
3. **Decoupled API Client**:
   - Seamlessly talks to `http://localhost:5001/api/v1` via `src/api/client.ts`.
   - Transmits HttpOnly refresh token credentials and handles automatic access token renewal on 401s.
