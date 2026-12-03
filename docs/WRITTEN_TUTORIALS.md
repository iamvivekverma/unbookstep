# Written tutorials

A course is one of three types, chosen when it is created:

| Type (`format`) | Lessons | Students read it |
| --- | --- | --- |
| `video` | every lesson is a YouTube video, with optional notes under it | on the course page, one lesson at a time without reloading |
| `written` | every lesson is an article (no video at all) | as a written tutorial: an overview page, then one page per lesson |
| `both` | any mix of video lessons and written lessons | on the course page, like a video course |

Only `written` courses use the new reader. Video courses are unchanged.

## What students see

- `/courses/<course>` is the **overview**: what the tutorial covers, how long it takes, the lessons by section, and one button (Start reading, or Continue where you stopped).
- `/courses/<course>/<lesson>` is the **reader**: contents of the course on the left (sections you can fold, a tick on finished lessons), the lesson in the middle, the headings of the lesson on the right ("On this page", highlighting where you are). On a phone the contents open from a button.
- The contents column can be hidden with the button beside the breadcrumb, or by pressing `[`. The choice is remembered on that device.
- Every lesson has its own address, so it can be linked to, bookmarked and found by search engines (it is in `sitemap.xml`). A lesson number or id in the address redirects to the lesson's own address, and the older `/courses/<course>?lesson=3` links keep working.
- Signed-in students get progress ticks, "Mark complete & continue", their own notes, and the study assistant. `- [ ]` checklists in a lesson can be ticked and are remembered on that device.

## What authors do (admin studio)

1. **Create the course** and pick its type. A written tutorial has no playlist.
2. **Add lessons.** *Add lesson* opens the editor: a title, the text in Markdown with a toolbar and a live preview, and on the right the section, summary, address and visibility.
3. **Write as a draft.** A new written lesson starts as a draft. Students never see drafts (not in the contents, the sitemap, the counts, progress or the study assistant). Publish it when it is ready; a written lesson cannot be published empty.
4. **Order it.** Lessons are listed by section. Use the arrows to move a lesson; the numbers are updated, and syllabus links (`[v3]`) follow their lessons.
5. **Nothing is lost.** Unsaved text is kept in the browser while typing (and offered back after a closed tab), and leaving with unsaved changes asks first. Saving or deleting a lesson no longer resets the course form.

A lesson keeps its address when it is renamed, so links never break. The address can be changed on purpose, and is checked to be unique within the course.

## Writing lessons

The text of a lesson is Markdown. The reader draws it with its own renderer, so it can also be previewed exactly in the studio.

~~~markdown
## A heading            (the lesson's own title is the page title; start at ##)
### A subheading         (## and ### make up "On this page")

**bold**, *italic*, ~~strike~~, `code`, [a link](https://example.com), <kbd>Ctrl</kbd>

- bullets, 1. numbers, nested by indenting
- [ ] a checklist item students can tick

> [!NOTE]               also TIP, IMPORTANT, WARNING, CAUTION
> A callout.

```js title="server.js" {2,4-5}
code with a language, a file name and highlighted lines
```

| Column | Column |
| :--- | ---: |
| Cell | Cell |

![Describe the picture](/images/diagram.png "Optional caption")
~~~

- A first heading that only repeats the lesson title is hidden, and heading levels are tidied, so `#`, `###` and `##` in any order give a clean outline.
- `:::tip Title` ... `:::` is accepted as another way to write a callout.
- Code is coloured for JavaScript/TypeScript, JSON, YAML, Dockerfile, shell, HTML, CSS, Python, SQL, Go, Rust, Java and more; other languages show as plain text.
- **Raw HTML is not supported** (it is shown as text) and links to `javascript:` and similar are refused. Nothing a mentor writes can run script on a student's page.
- **Pictures** must be on this site (`/images/name.png`, put the file in the front end's `public/images`) or embedded as `data:image/...;base64`. A picture on another website is not loaded, because the content security policy blocks it and loading it would tell that website who is reading. It is shown as a link instead. The editor warns about these.

## Data model

A lesson has (see `server/src/models/Lesson.model.ts`):

| Field | Meaning |
| --- | --- |
| `kind` | `video` or `article`. Missing on older lessons: a real YouTube id means video, anything else (the old `"written"` placeholder) means article |
| `youtubeId` | only for video lessons. A pasted YouTube link is accepted and reduced to the id on the server |
| `notesMarkdown` | the text: the whole lesson for an article, the notes under the video for a video |
| `slug` | the lesson's address in its course, unique per course. Missing on older lessons: shown as `lesson-<number>` |
| `section` | the chapter it sits under in the contents |
| `description` | a one-line summary (shown under the title, in the contents and in search results) |
| `readingMinutes` | worked out when the text is saved (200 words a minute, 40 lines of code a minute) |
| `isPublished` | `false` for a draft. Missing on older lessons: published |

Rules (all in `server/src/services/lesson-planning.ts`, unit-tested, used by both the admin studio and the mentor API):

- A `written` course only accepts articles, a `video` course only videos. Changing a course's type is refused while its lessons do not fit (409).
- A video lesson needs a video; a published article needs text.
- Lesson numbers and addresses are unique within a course; asking for one that is taken is a 409, never silently changed.

## Public API

`GET /courses/:slug/outline` returns the course and its lessons **without their text**: `{ course: { ..., lessonCount, readingMinutes }, lessons: [{ _id, slug, order, title, description, kind, section, durationSecs, readingMinutes }] }`.

`GET /courses/:slug/lessons/:ref` returns `{ course, lesson (with notesMarkdown), previous, next }`. `ref` is the lesson's address, its number, or its id.

Both only ever include published lessons of published courses.

## Moving existing data

Run once after deploying (it only fills in what is missing, so running it twice changes nothing):

~~~sh
npm run migrate:lessons --prefix server            # preview: shows what would change
npm run migrate:lessons --prefix server -- --apply
~~~

It gives older lessons a kind, an address and a reading time, clears the `"written"` placeholder, and takes the section from the course syllabus (a lesson linked as `[v3]` under `## Basics` goes in "Basics").

Lessons work without the migration (the missing values are worked out on the fly), but addresses are only stable once stored.

## Tests

`server/tests/lesson-content.test.ts`, `lesson-planning.test.ts`, `lesson-validators.test.ts` and `lesson-migration.test.ts` need no database. `written-tutorials.integration.test.ts` needs a local MongoDB (it skips itself without one). The front end's reader logic is tested in `client/tests/reader-*.test.ts` and `studio-lesson-form.test.ts`.
