"use client";

import { useDeferredValue, useEffect, useId, useMemo, useRef, useState, type ReactNode } from "react";
import apiClient from "@/api/client";
import { useConfirm } from "@/components/ConfirmDialog";
import {
  ago,
  clearDraft,
  draftKey,
  emptyLessonForm,
  formFromLesson,
  formsDiffer,
  lessonPayload,
  readDraft,
  sectionNames,
  validateLessonForm,
  writeDraft,
  type LessonForm,
  type LessonKind,
  type SavedDraft,
  type StudioLesson,
} from "@/lib/admin/lesson-form";
import { autoSlug } from "@/lib/admin/slug";
import { studioMessage } from "@/lib/admin/studio-errors";
import { serverFieldErrors } from "@/lib/api-errors";
import { prepareArticle } from "@/lib/reader/headings";
import { lintLesson } from "@/lib/reader/lint";
import { parseMarkdown, inlineToText } from "@/lib/reader/markdown";
import { estimateReadingMinutes } from "@/lib/reader/reading-time";
import { openLessonHref } from "@/lib/reader/urls";
import { parseYouTubeId } from "@/lib/youtube";
import CoursePreviewModal from "../studio/CoursePreviewModal";
import MarkdownEditor from "./MarkdownEditor";

type Props = {
  mode?: "admin" | "mentor";
  course: { id: string; slug: string; format: "video" | "written" | "both"; isPublished: boolean };
  lessons: StudioLesson[];
  /** The lesson being edited, or null for a new one. */
  lesson: StudioLesson | null;
  /** The kind of a new lesson. */
  newKind: LessonKind;
  onClose: () => void;
  /** Called after every successful save, so the list behind the editor can refresh. */
  onSaved: (lesson: StudioLesson) => void;
  onDirtyChange?: (dirty: boolean) => void;
};

function Field({ label, hint, error, htmlFor, children }: { label: string; hint?: ReactNode; error?: string; htmlFor: string; children: ReactNode }) {
  return (
    <div className="studio-field">
      <label htmlFor={htmlFor}>{label}</label>
      {children}
      {error ? (
        <p className="studio-error" id={`${htmlFor}-error`} role="alert">
          {error}
        </p>
      ) : hint ? (
        <p className="studio-hint" id={`${htmlFor}-hint`}>
          {hint}
        </p>
      ) : null}
    </div>
  );
}

const countWords = (text: string) => text.split(/\s+/).filter((word) => /[\p{L}\p{N}]/u.test(word)).length;

function findHeadingOffset(source: string, headingText: string): number {
  const lines = source.split("\n");
  let offset = 0;
  for (const line of lines) {
    if (/^ {0,3}#{1,6}[ \t]+\S/.test(line)) {
      const blocks = parseMarkdown(line);
      const first = blocks[0];
      if (first && first.type === "heading" && inlineToText(first.children).trim() === headingText.trim()) {
        return offset;
      }
    }
    offset += line.length + 1;
  }
  return -1;
}

/**
 * Writing or editing one lesson: a written lesson (the text is the lesson) or a video lesson (a video, with optional notes).
 * Everything is checked as you go, unsaved text survives a closed tab, and the preview is drawn by the code students see.
 */
export default function LessonEditor({ mode = "admin", course, lessons, lesson, newKind, onClose, onSaved, onDirtyChange }: Props) {
  const confirmDialog = useConfirm();
  const id = useId();
  const rootRef = useRef<HTMLDivElement | null>(null);
  const textRef = useRef<HTMLTextAreaElement | null>(null);

  useEffect(() => {
    const el = rootRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    // Scroll the lesson editor cleanly below the fixed navbar if the user was scrolled down the course page.
    if (rect.top < 76) {
      el.scrollIntoView({ block: "start", behavior: "auto" });
    }
  }, []);

  const initial = useMemo(() => (lesson ? formFromLesson(lesson) : emptyLessonForm(newKind, lessons[lessons.length - 1]?.section ?? "")), []); // eslint-disable-line react-hooks/exhaustive-deps
  const [form, setForm] = useState<LessonForm>(initial);
  const [base, setBase] = useState<LessonForm>(initial);
  const [lessonId, setLessonId] = useState<string | null>(lesson?.id ?? null);
  const [order, setOrder] = useState<number>(lesson?.order ?? lessons.reduce((max, l) => Math.max(max, l.order), 0) + 1);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [banner, setBanner] = useState<{ tone: "error" | "ok"; text: string } | null>(null);
  const [saving, setSaving] = useState(false);
  const [savedAt, setSavedAt] = useState<number | null>(null);
  const [, setAgoTick] = useState(0);
  const [previewOpen, setPreviewOpen] = useState(false);
  const [restorable, setRestorable] = useState<SavedDraft | null>(null);

  const dirty = formsDiffer(form, base);
  const key = draftKey(course.id, lessonId ?? "new", form.kind);
  const isArticle = form.kind === "article";

  useEffect(() => {
    onDirtyChange?.(dirty);
    return () => onDirtyChange?.(false);
  }, [dirty, onDirtyChange]);

  useEffect(() => {
    if (!savedAt || dirty) return;
    const timer = window.setInterval(() => setAgoTick((n) => n + 1), 30_000);
    return () => window.clearInterval(timer);
  }, [savedAt, dirty]);

  /* Unsaved text from an earlier visit */
  useEffect(() => {
    const draft = readDraft(localStorage, key);
    if (draft && formsDiffer(draft.form, base)) setRestorable(draft);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  /* Keep what is being typed in this browser, a moment after the last keystroke */
  useEffect(() => {
    if (!dirty) return;
    const timer = setTimeout(() => writeDraft(localStorage, key, form), 800);
    return () => clearTimeout(timer);
  }, [form, dirty, key]);

  /* Closing the tab with unsaved changes asks first */
  useEffect(() => {
    if (!dirty) return;
    const warn = (event: BeforeUnloadEvent) => {
      event.preventDefault();
    };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);

  function update(patch: Partial<LessonForm>) {
    setForm((current) => ({ ...current, ...patch }));
    setErrors((current) => {
      const next = { ...current };
      for (const field of Object.keys(patch)) delete next[field];
      if ("isPublished" in patch || "kind" in patch) delete next.notesMarkdown;
      if ("duration" in patch) delete next.durationSecs;
      return next;
    });
  }

  // A second press of Save, or Ctrl+S while a save is running, must not send the lesson twice.
  const savingRef = useRef(false);

  async function save(closeAfter = false) {
    if (savingRef.current) return;
    const problems = validateLessonForm(form);
    if (Object.keys(problems).length) {
      setErrors(problems);
      setBanner({ tone: "error", text: Object.values(problems)[0]! });
      return;
    }
    savingRef.current = true;
    setSaving(true);
    setBanner(null);
    try {
      const body = JSON.stringify(lessonPayload(form, lessonId ? "update" : "create"));
      const updateUrl = mode === "mentor" ? `/courses/mine/${course.id}/lessons/${lessonId}` : `/admin/lessons/${lessonId}`;
      const createUrl = mode === "mentor" ? `/courses/mine/${course.id}/lessons` : `/admin/courses/${course.id}/lessons`;
      const data = lessonId
        ? await apiClient.request<{ lesson: StudioLesson }>(updateUrl, { method: "PATCH", body })
        : await apiClient.request<{ lesson: StudioLesson }>(createUrl, { method: "POST", body });
      const saved = data.lesson;
      clearDraft(localStorage, key);
      const next: LessonForm = { ...form, slug: saved.slug ?? form.slug, slugTouched: false, youtubeId: saved.youtubeId ?? form.youtubeId };
      setForm(next);
      setBase(next);
      setLessonId(saved.id);
      setOrder(saved.order);
      setSavedAt(Date.now());
      setErrors({});
      setRestorable(null);
      setBanner({ tone: "ok", text: saved.isPublished ? "Saved. Students can see this lesson." : "Saved as a draft. Students cannot see it yet." });
      onSaved(saved);
      if (closeAfter) onClose();
    } catch (error) {
      setErrors(serverFieldErrors(error));
      setBanner({ tone: "error", text: studioMessage(error) });
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
  }

  async function close() {
    if (dirty) {
      const ok = await confirmDialog({ title: "Discard your changes?", message: "This lesson has changes that are not saved yet.", confirmText: "Discard", danger: true });
      if (!ok) return;
      clearDraft(localStorage, key);
    }
    onClose();
  }

  /* Ctrl/Cmd + S saves from anywhere on the page */
  const saveRef = useRef(save);
  saveRef.current = save;
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      // The text box handles Ctrl+S itself (and says so with preventDefault), so this is only for the rest of the page.
      if ((event.metaKey || event.ctrlKey) && !event.shiftKey && event.key.toLowerCase() === "s" && !event.defaultPrevented) {
        event.preventDefault();
        void saveRef.current(false);
      }
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, []);

  /* Things worked out from the text, a moment behind the typing so a long lesson stays smooth */
  const body = useDeferredValue(form.notesMarkdown);
  const outline = useMemo(() => prepareArticle(parseMarkdown(body), { title: form.title }).toc, [body, form.title]);
  const issues = useMemo(() => lintLesson(body, { title: form.title, kind: form.kind, published: form.isPublished }), [body, form.title, form.kind, form.isPublished]);
  const minutes = estimateReadingMinutes(body);
  const words = useMemo(() => countWords(body), [body]);

  function jumpTo(text: string) {
    const el = textRef.current;
    if (!el) return;
    const pos = findHeadingOffset(el.value, text);
    if (pos < 0) return;
    el.focus();
    el.setSelectionRange(pos, pos);
  }

  const sections = sectionNames(lessons);
  const address = form.slug.trim() || autoSlug(form.title, order);
  const videoId = parseYouTubeId(form.youtubeId);
  const canChooseKind = !lessonId && course.format === "both";

  return (
    <div className="studio-lesson" ref={rootRef}>
      <header className="studio-bar">
        <button type="button" className="studio-back" onClick={close}>
          <span aria-hidden="true">←</span> Lessons
        </button>
        <span className="studio-status" role="status">
          {dirty ? "Unsaved changes" : savedAt ? `Saved ${ago(savedAt)}` : ""}
        </span>
        <div className="studio-actions">
          <button type="button" className="button button-ghost button-sm" onClick={() => setPreviewOpen(true)}>
            Preview
          </button>
          <button type="button" className="button button-ghost button-sm" onClick={() => save(true)} disabled={saving}>
            Save &amp; close
          </button>
          <button type="button" className="button button-primary button-sm" onClick={() => save(false)} disabled={saving || (!dirty && Boolean(lessonId))}>
            {saving ? "Saving…" : "Save"}
          </button>
        </div>
      </header>

      {restorable ? (
        <div className="studio-notice" role="status">
          <span>
            Found unsaved text from {ago(restorable.savedAt)}: “{restorable.form.title.trim() || "Untitled"}”.
          </span>
          <button
            type="button"
            className="studio-link"
            onClick={() => {
              setForm(restorable.form);
              setRestorable(null);
            }}
          >
            Restore it
          </button>
          <button
            type="button"
            className="studio-link"
            onClick={() => {
              clearDraft(localStorage, key);
              setRestorable(null);
            }}
          >
            Discard
          </button>
        </div>
      ) : null}
      {banner ? (
        <div className={`studio-notice is-${banner.tone}`} role={banner.tone === "error" ? "alert" : "status"}>
          {banner.text}
        </div>
      ) : null}

      <div className="studio-lesson-grid">
        <div className="studio-main">
          <label className="md-visually-hidden" htmlFor={`${id}-title`}>
            Lesson title
          </label>
          <input
            id={`${id}-title`}
            className="studio-title"
            value={form.title}
            onChange={(event) => update({ title: event.target.value })}
            placeholder={isArticle ? "Lesson title" : "Video title"}
            maxLength={240}
            aria-invalid={errors.title ? true : undefined}
            aria-describedby={errors.title ? `${id}-title-error` : undefined}
            autoFocus={!lesson}
          />
          {errors.title ? (
            <p className="studio-error" id={`${id}-title-error`} role="alert">
              {errors.title}
            </p>
          ) : null}

          {canChooseKind ? (
            <div className="studio-kind" role="radiogroup" aria-label="Kind of lesson">
              {(["article", "video"] as const).map((option) => (
                <button
                  key={option}
                  type="button"
                  role="radio"
                  aria-checked={form.kind === option}
                  className="studio-kind-option"
                  onClick={() => {
                    setForm((current) => ({
                      ...current,
                      kind: option,
                      isPublished: option === "article" && !current.notesMarkdown.trim() ? false : current.isPublished,
                    }));
                    setRestorable(null);
                  }}
                >
                  {option === "article" ? "Written lesson" : "Video lesson"}
                </button>
              ))}
            </div>
          ) : null}

          {!isArticle ? (
            <div className="studio-video">
              <Field label="YouTube link or video ID" htmlFor={`${id}-video`} error={errors.youtubeId} hint={videoId ? `Video ID: ${videoId}` : "Paste any YouTube link or 11-character ID (optional while saved as a draft)."}>
                <input id={`${id}-video`} value={form.youtubeId} onChange={(event) => update({ youtubeId: event.target.value })} placeholder="https://youtu.be/…" inputMode="url" aria-invalid={errors.youtubeId ? true : undefined} aria-describedby={`${id}-video-${errors.youtubeId ? "error" : "hint"}`} />
              </Field>
            </div>
          ) : null}

          <MarkdownEditor
            value={form.notesMarkdown}
            onChange={(value) => update({ notesMarkdown: value })}
            title={form.title}
            onSave={() => save(false)}
            textareaRef={textRef}
            invalid={Boolean(errors.notesMarkdown)}
            describedBy={errors.notesMarkdown ? `${id}-text-error` : undefined}
            minHeight={isArticle ? 520 : 280}
            placeholder={isArticle ? undefined : "Notes under the video (optional). Students can read them while they watch."}
          />
          {errors.notesMarkdown ? (
            <p className="studio-error" id={`${id}-text-error`} role="alert">
              {errors.notesMarkdown}
            </p>
          ) : (
            <p className="studio-hint">
              Pictures: click <strong>Image</strong> in the toolbar to upload a diagram (PNG, JPEG, WebP or GIF up to 2&nbsp;MB), or reuse a previous upload from <strong>My uploads</strong>. Pictures on third-party sites are blocked for student privacy.
            </p>
          )}
        </div>

        <aside className="studio-side" aria-label="Lesson details">
          <section>
            <h3>Visibility</h3>
            <div className="studio-segment" role="radiogroup" aria-label="Visibility">
              {([false, true] as const).map((published) => (
                <button key={String(published)} type="button" role="radio" aria-checked={form.isPublished === published} onClick={() => update({ isPublished: published })}>
                  {published ? "Published" : "Draft"}
                </button>
              ))}
            </div>
            <p className="studio-hint">{form.isPublished ? (course.isPublished ? "Students can view this lesson now." : "Ready for learners once the course is approved and published.") : "Hidden from students in the public catalog. Studio reviewers/admins can still inspect drafts."}</p>
          </section>

          <section>
            <h3>Details</h3>
            <Field label="Section" htmlFor={`${id}-section`} error={errors.section} hint="The chapter this lesson sits under in the contents.">
              <input id={`${id}-section`} list={`${id}-sections`} value={form.section} onChange={(event) => update({ section: event.target.value })} placeholder="For example: Getting started" maxLength={120} />
              <datalist id={`${id}-sections`}>
                {sections.map((name) => (
                  <option key={name} value={name} />
                ))}
              </datalist>
            </Field>
            <Field label="Summary" htmlFor={`${id}-summary`} hint={`${form.description.trim().length} chars (recommended ~160) · One or two sentences, shown under the title and in search results.`}>
              <textarea id={`${id}-summary`} rows={3} value={form.description} onChange={(event) => update({ description: event.target.value })} />
            </Field>
            <Field
              label="Address"
              htmlFor={`${id}-slug`}
              error={errors.slug}
              hint={
                <>
                  <strong>{openLessonHref(course, { slug: address, order })}</strong>
                  {lesson?.isPublished && course.isPublished && form.slugTouched && form.slug !== (lesson.slug ?? "") ? (
                    <span className="block text-danger mt-1">Changing a published lesson address changes its URL.</span>
                  ) : null}
                </>
              }
            >
              <input
                id={`${id}-slug`}
                value={form.slug}
                onChange={(event) => update({ slug: event.target.value.toLowerCase(), slugTouched: true })}
                placeholder={autoSlug(form.title, order)}
                aria-invalid={errors.slug ? true : undefined}
                aria-describedby={`${id}-slug-${errors.slug ? "error" : "hint"}`}
                autoCapitalize="none"
                spellCheck={false}
              />
            </Field>
            {!isArticle ? (
              <Field label="Length" htmlFor={`${id}-duration`} error={errors.duration ?? errors.durationSecs} hint="Minutes and seconds, like 12:30.">
                <input id={`${id}-duration`} value={form.duration} onChange={(event) => update({ duration: event.target.value })} placeholder="12:30" inputMode="numeric" />
              </Field>
            ) : null}
          </section>

          {issues.length ? (
            <section>
              <h3>Checks</h3>
              <ul className="studio-checks">
                {issues.map((issue, index) => (
                  <li key={index} data-level={issue.level}>
                    <span className="studio-check-label">{issue.level === "error" ? "Fix" : issue.level === "warning" ? "Check" : "Tip"}</span>
                    {issue.message}
                    {issue.line ? <span className="studio-check-line"> (line {issue.line})</span> : null}
                  </li>
                ))}
              </ul>
            </section>
          ) : null}

          {outline.length ? (
            <section>
              <h3>Outline</h3>
              <ul className="studio-outline">
                {outline.map((entry) => (
                  <li key={entry.id} className={entry.level === 3 ? "is-sub" : undefined}>
                    <button type="button" onClick={() => jumpTo(entry.text)}>
                      {entry.text}
                    </button>
                  </li>
                ))}
              </ul>
            </section>
          ) : null}

          {body.trim() ? (
            <p className="studio-stats">
              {words.toLocaleString("en")} words{minutes ? ` · about ${minutes} min read` : ""}
            </p>
          ) : null}
        </aside>
      </div>
      <CoursePreviewModal
        open={previewOpen}
        onClose={() => setPreviewOpen(false)}
        title={`Course: ${course.slug}`}
        tagline=""
        description=""
        format={course.format}
        language=""
        syllabusMarkdown=""
        initialLessonId={lessonId ?? "preview-current"}
        lessons={[
          {
            id: lessonId ?? "preview-current",
            courseId: course.id,
            kind: form.kind,
            youtubeId: videoId ?? null,
            slug: address,
            section: form.section.trim() || null,
            title: form.title.trim() || "Untitled lesson",
            description: form.description.trim() || null,
            order,
            durationSecs: null,
            notesMarkdown: form.notesMarkdown,
            readingMinutes: minutes ?? null,
            isPublished: form.isPublished,
          },
        ]}
      />
    </div>
  );
}
