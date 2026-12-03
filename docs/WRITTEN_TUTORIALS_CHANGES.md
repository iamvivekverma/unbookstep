# Written tutorials: what changed

## The problems that were fixed

- **Written lessons could not be created.** The server required an 11-character YouTube id on every lesson, so a written lesson needed a fake one (the sample data used the placeholder `"written"`, which the API would have rejected). Lessons now have a `kind`; written lessons have no video.
- **The studio could not set a course's type**, and it only offered "Add video". It now has a course-type chooser and a written-lesson editor.
- **Written lessons were a tab inside the video page**: no contents, no headings, no address of their own, and Markdown tables and block quotes were shown as raw text. There is now a reader page (see WRITTEN_TUTORIALS.md) and a Markdown renderer that handles them.
- **Saving a course in the studio was rejected by the server** (the form sends `slug`, the update schema refused it).
- **A partial course update reset `isPublished`, `order`, `language` and `format`** (zod 4 applies defaults inside `.partial()`). Update schemas are now built without defaults and tested under both zod 3 and 4.
- **Saving or deleting a lesson wiped unsaved course and syllabus edits** (the form reset on every reload of the list).
- **Signed-in students lost their place on the course page**: `pickNextLesson()` returns `{ state, lesson }` and the page used it as if it were the lesson, so the active lesson became `undefined` and notes failed to load. Fixed.
- **"Continue where you left off" never appeared for signed-out visitors** (the viewer saved a different shape from the one the home page reads). Fixed.
- **The profile page referenced `signIn` without importing it.** Fixed.
- **The seed syllabi were in a format the syllabus parser ignores** (`### Module` and `(lesson: N)`), so the Syllabus tab never showed for sample courses. Rewritten as `## Module` and `[vN]`. The third sample lesson's text did not match its title; the sample written course is rewritten.
- **Demo courses and mentors were shown to real visitors when the API returned nothing.** They now appear only outside production builds.

## New

Server: `utils/lesson-content.ts`, `services/lesson-planning.ts`, `services/lesson-authoring.service.ts`, `services/lesson-migration.ts`, `scripts/migrate-lessons.ts`, `config/seed-handbook.ts`; endpoints `GET /courses/:slug/outline`, `GET /courses/:slug/lessons/:ref`, `PUT /courses/:slug/lessons/order`, `PUT /admin/courses/:courseId/lessons/order`.

Client: `app/courses/[slug]/[lesson]/` (the reader), `components/reader/*`, `components/markdown/*` (renderer, code block with copy, tickable checklists), `components/admin/*` (lesson editor, markdown editor, lesson list), `lib/reader/*` (parser, syntax colouring, headings, outline, editor commands, lesson checks), `lib/admin/*`, `lib/youtube.ts`, `app/reader.css`, `app/studio.css`.

Docs: `docs/WRITTEN_TUTORIALS.md`, `docs/API.md` (new endpoints).

## Changed

Server: `Lesson.model.ts` (kind, slug, section, readingMinutes, isPublished; youtubeId optional), `course/admin.validators.ts`, `common.validators.ts`, `course.service.ts`, `admin.service.ts`, `learning.service.ts` (drafts hidden, correct resume link), `student-ai.service.ts` and `community.service.ts` (drafts hidden), `admin-ai.service.ts`, routes and controllers, `seed.ts`, `package.json` (`migrate:lessons`).

Client: `api/server.ts`, `courses/[slug]/page.tsx` (written courses get the overview), `CourseViewer.tsx`, `AdminPanel.tsx`, `ContinueLearning.tsx`, `CourseIndex.tsx`, `ProfilePage.tsx`, `layout.tsx` (remembers whether the contents panel is hidden before the first paint), `sitemap.ts` (lists written lessons), `lib/readiness.ts`. Removed: `components/Markdown.tsx` (replaced by `components/markdown/Markdown.tsx`).

## Before you deploy

1. `npm install`, then `npm test` in `server` and `client`.
2. `npm run migrate:lessons --prefix server` (preview), then `-- --apply`.
3. Pictures in lessons must be files in `client/public/images` (the content security policy blocks other websites, on purpose).

## What was and was not verified

Verified here: 62 server unit tests (under zod 3 and zod 4) and 193 client tests pass; the reader, overview, Markdown renderer and lesson editor were rendered on the server, hydrated in headless Chromium with no console warnings, and driven by a 36-step browser script (typing, toolbar, validation, saving, drafts, errors).

Not run here (no MongoDB, no installed packages): the full `next build`, the existing server integration tests, and `server/tests/written-tutorials.integration.test.ts`, which was written to exercise the real database queries. Please run it once with a local MongoDB.
