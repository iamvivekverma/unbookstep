"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { Plus, Save, Archive, ExternalLink } from "lucide-react";
import AiFloatingButton from "../AiFloatingButton";
import SyllabusEditor from "../SyllabusEditor";
import CourseReadiness from "../CourseReadiness";
import MentorApplicationsManager from "../MentorApplicationsManager";
import ReviewsModeration from "../ReviewsModeration";
import apiClient, { ApiClientError } from "@/api/client";
import { useConfirm } from "../ConfirmDialog";
import { parseApiDate } from "@/lib/date";
import LessonEditor from "../admin/LessonEditor";
import LessonList from "../admin/LessonList";
import { moveItem, type LessonKind, type StudioLesson } from "@/lib/admin/lesson-form";
import { slugifyTitle } from "@/lib/admin/slug";
import { studioMessage } from "@/lib/admin/studio-errors";

export type StudioMode = "admin" | "mentor";
export type CourseFormat = "video" | "written" | "both";

type MentorOption = {
  id: string;
  name: string;
  slug: string;
  title: string;
};

type StudioCourse = {
  id: string;
  slug: string;
  title: string;
  tagline: string;
  description: string;
  playlistUrl: string | null;
  mentorId?: string | null;
  startDate: string | null;
  isPublished: boolean;
  order: number;
  videoCount: number;
  language: string | null;
  format?: CourseFormat | null;
  syllabusMarkdown: string | null;
  videos: StudioLesson[];
};

type CourseFormState = {
  slug: string;
  title: string;
  tagline: string;
  description: string;
  playlistUrl: string;
  mentorId: string;
  startDate: string;
  order: number;
  isPublished: boolean;
  language: string;
  format: CourseFormat;
  syllabusMarkdown: string;
};

const EMPTY_COURSE_FORM: CourseFormState = {
  slug: "",
  title: "",
  tagline: "",
  description: "",
  playlistUrl: "",
  mentorId: "",
  startDate: "",
  order: 0,
  isPublished: false,
  language: "",
  format: "both",
  syllabusMarkdown: "",
};

const FORMAT_LABEL: Record<CourseFormat, string> = {
  video: "Video course",
  written: "Written tutorial",
  both: "Video + written",
};

function toCourseForm(course: StudioCourse): CourseFormState {
  return {
    slug: course.slug,
    title: course.title,
    tagline: course.tagline,
    description: course.description,
    playlistUrl: course.playlistUrl ?? "",
    mentorId: course.mentorId ?? "",
    startDate: course.startDate ? course.startDate.slice(0, 10) : "",
    order: course.order,
    isPublished: course.isPublished,
    language: course.language ?? "",
    format: (course.format ?? "both") as CourseFormat,
    syllabusMarkdown: course.syllabusMarkdown ?? "",
  };
}

function courseFormsDiffer(a: CourseFormState, b: CourseFormState): boolean {
  return (
    a.slug !== b.slug ||
    a.title !== b.title ||
    a.tagline !== b.tagline ||
    a.description !== b.description ||
    a.playlistUrl !== b.playlistUrl ||
    a.mentorId !== b.mentorId ||
    a.startDate !== b.startDate ||
    a.order !== b.order ||
    a.isPublished !== b.isPublished ||
    a.language !== b.language ||
    a.format !== b.format ||
    a.syllabusMarkdown !== b.syllabusMarkdown
  );
}

function cleanTypedSlug(value: string): string {
  return value.toLowerCase().replace(/[^a-z0-9\s-]/g, "").replace(/\s+/g, "-");
}

function auditActionTone(action: string): "create" | "update" | "delete" {
  const lower = action.toLowerCase();
  if (/(create|approve|publish|restore)/.test(lower)) return "create";
  if (/(delete|reject|archive|remove)/.test(lower)) return "delete";
  return "update";
}

function studioEndpoints(mode: StudioMode) {
  if (mode === "admin") {
    return {
      list: "/admin/courses",
      createCourse: "/admin/courses",
      updateCourse: (courseId: string) => `/admin/courses/${courseId}`,
      archiveCourse: (courseId: string) => `/admin/courses/${courseId}`,
      getLesson: (_courseId: string, lessonId: string) => `/admin/lessons/${lessonId}`,
      updateLesson: (_courseId: string, lessonId: string) => `/admin/lessons/${lessonId}`,
      archiveLesson: (_courseId: string, lessonId: string) => `/admin/lessons/${lessonId}`,
      reorderLessons: (courseId: string) => `/admin/courses/${courseId}/lessons/order`,
    };
  }
  return {
    list: "/courses/mine",
    createCourse: "/courses/mine",
    updateCourse: (courseId: string) => `/courses/mine/${courseId}`,
    archiveCourse: (courseId: string) => `/courses/mine/${courseId}`,
    getLesson: (courseId: string, lessonId: string) => `/courses/mine/${courseId}/lessons/${lessonId}`,
    updateLesson: (courseId: string, lessonId: string) => `/courses/mine/${courseId}/lessons/${lessonId}`,
    archiveLesson: (courseId: string, lessonId: string) => `/courses/mine/${courseId}/lessons/${lessonId}`,
    reorderLessons: (courseId: string) => `/courses/mine/${courseId}/lessons/order`,
  };
}

export default function CourseStudio({ mode, userEmail }: { mode: StudioMode; userEmail: string }) {
  const isAdmin = mode === "admin";
  const endpoints = useMemo(() => studioEndpoints(mode), [mode]);
  const storageKey = isAdmin ? "unbookstep:admin:selectedCourseId" : "unbookstep:mentor:selectedCourseId";
  const confirmDialog = useConfirm();

  const [adminTab, setAdminTab] = useState<"courses" | "mentors" | "reviews">("courses");
  const [courses, setCourses] = useState<StudioCourse[]>([]);
  const [mentors, setMentors] = useState<MentorOption[]>([]);
  const [selectedId, setSelectedId] = useState("");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState("");
  const [messageType, setMessageType] = useState<"success" | "error">("success");
  const [courseForm, setCourseForm] = useState<CourseFormState>(EMPTY_COURSE_FORM);
  const [baseCourseForm, setBaseCourseForm] = useState<CourseFormState>(EMPTY_COURSE_FORM);
  const [courseSlugTouched, setCourseSlugTouched] = useState(false);
  const [newCourse, setNewCourse] = useState(false);
  const [editor, setEditor] = useState<{ lesson: StudioLesson | null; kind: LessonKind } | null>(null);
  const [busy, setBusy] = useState(false);
  const [overview, setOverview] = useState<{
    counts: Record<string, number>;
    activity: Array<{ id: string; action: string; entityType: string; summary: string; createdAt: string }>;
  } | null>(null);

  const selectedIdRef = useRef(selectedId);
  selectedIdRef.current = selectedId;
  const lessonDirtyRef = useRef(false);
  const toastTimerRef = useRef<number | null>(null);
  const editSeqRef = useRef(0);

  const handleLessonDirtyChange = useCallback((dirty: boolean) => {
    lessonDirtyRef.current = dirty;
  }, []);

  const clearToastTimer = useCallback(() => {
    if (toastTimerRef.current !== null) {
      window.clearTimeout(toastTimerRef.current);
      toastTimerRef.current = null;
    }
  }, []);

  const flashSuccess = useCallback(
    (text: string) => {
      clearToastTimer();
      setMessageType("success");
      setMessage(text);
      toastTimerRef.current = window.setTimeout(() => {
        setMessage("");
        toastTimerRef.current = null;
      }, 4000);
    },
    [clearToastTimer]
  );

  const flashError = useCallback(
    (text: string) => {
      clearToastTimer();
      setMessageType("error");
      setMessage(text);
    },
    [clearToastTimer]
  );

  useEffect(() => () => clearToastTimer(), [clearToastTimer]);

  const selected = useMemo(
    () => courses.find((course) => course.id === selectedId) ?? null,
    [courses, selectedId]
  );
  const lessonRefs = useMemo(
    () =>
      (selected?.videos ?? []).map((v) => ({
        order: v.order,
        title: v.title,
        hasNotes: v.hasNotes ?? Boolean(v.notesMarkdown?.trim()),
        isPublished: v.isPublished,
      })),
    [selected]
  );
  const courseDirty = useMemo(() => {
    if (newCourse) return courseFormsDiffer(courseForm, EMPTY_COURSE_FORM);
    if (!selected) return false;
    return courseFormsDiffer(courseForm, baseCourseForm);
  }, [courseForm, baseCourseForm, newCourse, selected]);

  const load = useCallback(
    async (preferredCourseId?: string): Promise<StudioCourse[]> => {
      setLoading(true);
      try {
        const data = await apiClient.request<{
          courses: StudioCourse[];
          mentors?: MentorOption[];
          overview?: NonNullable<typeof overview>;
        }>(endpoints.list);
        const list = data.courses ?? [];
        setCourses(list);
        if (data.mentors) setMentors(data.mentors);
        if (data.overview) setOverview(data.overview);

        const activeId = preferredCourseId !== undefined ? preferredCourseId : selectedIdRef.current;
        const storedId = typeof window !== "undefined" ? sessionStorage.getItem(storageKey) : null;
        const nextSelection =
          (activeId && list.find((c) => c.id === activeId)?.id) ||
          (storedId && list.find((c) => c.id === storedId)?.id) ||
          list[0]?.id ||
          "";

        setSelectedId(nextSelection);
        return list;
      } catch (error) {
        flashError(error instanceof ApiClientError ? error.message : "Unable to load courses.");
        return [];
      } finally {
        setLoading(false);
      }
    },
    [endpoints.list, flashError, storageKey]
  );

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    if (typeof window === "undefined") return;
    if (selectedId) sessionStorage.setItem(storageKey, selectedId);
    else sessionStorage.removeItem(storageKey);
  }, [selectedId, storageKey]);

  // Populate course form only when switching to a different selected course.
  useEffect(() => {
    if (!selected) return;
    const next = toCourseForm(selected);
    setCourseForm(next);
    setBaseCourseForm(next);
    setCourseSlugTouched(false);
    setEditor(null);
    lessonDirtyRef.current = false;
  }, [selected?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  async function confirmDiscardUnsaved(): Promise<boolean> {
    if (editor && lessonDirtyRef.current) {
      const ok = await confirmDialog({
        title: "Discard unsaved lesson edits?",
        message: "Your current lesson has changes that have not been saved yet.",
        confirmText: "Discard",
        danger: true,
      });
      if (!ok) return false;
      lessonDirtyRef.current = false;
    }
    if (courseDirty) {
      const ok = await confirmDialog({
        title: "Discard unsaved course edits?",
        message: "This course form or syllabus has unsaved changes.",
        confirmText: "Discard",
        danger: true,
      });
      if (!ok) return false;
    }
    return true;
  }

  async function switchAdminTab(tab: "courses" | "mentors" | "reviews") {
    if (tab === adminTab) return;
    if (adminTab === "courses" && !(await confirmDiscardUnsaved())) return;
    setEditor(null);
    setAdminTab(tab);
  }

  async function startCreateCourse() {
    if (!(await confirmDiscardUnsaved())) return;
    setNewCourse(true);
    setSelectedId("");
    setEditor(null);
    setCourseSlugTouched(false);
    setCourseForm(EMPTY_COURSE_FORM);
    setBaseCourseForm(EMPTY_COURSE_FORM);
  }

  async function selectCourse(courseId: string) {
    if (courseId === selectedId && !newCourse && !editor) return;
    if (!(await confirmDiscardUnsaved())) return;
    setNewCourse(false);
    setEditor(null);
    setSelectedId(courseId);
  }

  async function saveCourse() {
    if (!isAdmin && courseForm.isPublished) {
      const hasPublishedLesson = !newCourse && Boolean(selected?.videos.some((v) => v.isPublished));
      if (!hasPublishedLesson) {
        flashError("Add and publish at least one lesson before publishing this course.");
        return;
      }
    }

    setSaving(true);
    const wasNew = newCourse;
    const url = wasNew ? endpoints.createCourse : endpoints.updateCourse(selectedId);
    const method = wasNew ? "POST" : "PATCH";

    const payload: Record<string, unknown> = {
      slug: courseForm.slug.trim(),
      title: courseForm.title.trim(),
      tagline: courseForm.tagline.trim(),
      description: courseForm.description.trim(),
      playlistUrl: courseForm.format === "written" ? null : courseForm.playlistUrl.trim() || null,
      startDate: courseForm.startDate || null,
      isPublished: courseForm.isPublished,
      format: courseForm.format,
      ...(courseForm.language.trim() ? { language: courseForm.language.trim() } : { language: undefined }),
      syllabusMarkdown: courseForm.syllabusMarkdown.trim() || null,
    };
    if (isAdmin) {
      payload.order = Number.isFinite(courseForm.order) ? courseForm.order : 0;
      payload.mentorId = courseForm.mentorId || null;
    }

    try {
      const data = await apiClient.request<{ course: StudioCourse }>(url, {
        method,
        body: JSON.stringify(payload),
      });
      flashSuccess(wasNew ? "Course created." : "Course saved.");
      setNewCourse(false);
      const next = toCourseForm(data.course);
      setCourseForm(next);
      setBaseCourseForm(next);
      setCourseSlugTouched(false);
      await load(data.course.id);
    } catch (error) {
      flashError(studioMessage(error));
    } finally {
      setSaving(false);
    }
  }

  async function archiveCourse() {
    if (!selected || busy) return;
    const ok = await confirmDialog({
      title: "Archive this course?",
      message: `“${selected.title}” will disappear from the site. Its lessons and students' progress are kept.`,
      confirmText: "Archive course",
      danger: true,
    });
    if (!ok) return;
    setBusy(true);
    try {
      await apiClient.request(endpoints.archiveCourse(selected.id), { method: "DELETE" });
      if (typeof window !== "undefined") sessionStorage.removeItem(storageKey);
      setNewCourse(false);
      setEditor(null);
      lessonDirtyRef.current = false;
      flashSuccess("Course archived and removed from the public catalogue.");
      await load("");
    } catch (error) {
      flashError(error instanceof ApiClientError ? error.message : "Could not archive course.");
    } finally {
      setBusy(false);
    }
  }

  function startNewLesson(kind: LessonKind) {
    editSeqRef.current += 1;
    setEditor({ lesson: null, kind });
  }

  async function editLesson(summary: StudioLesson) {
    if (!selected) return;
    const seq = ++editSeqRef.current;
    const targetCourseId = selected.id;
    try {
      const { lesson } = await apiClient.request<{ lesson: StudioLesson }>(
        endpoints.getLesson(targetCourseId, summary.id)
      );
      if (seq !== editSeqRef.current || selectedIdRef.current !== targetCourseId) return;
      setEditor({ lesson, kind: lesson.kind });
    } catch (error) {
      if (seq !== editSeqRef.current) return;
      flashError(studioMessage(error));
    }
  }

  async function deleteLesson(lesson: StudioLesson) {
    if (!selected || busy) return;
    const ok = await confirmDialog({
      title: "Archive this lesson?",
      message: `“${lesson.title}” will be removed from the course. The other lessons keep their numbers.`,
      confirmText: "Archive lesson",
      danger: true,
    });
    if (!ok) return;
    setBusy(true);
    try {
      await apiClient.request(endpoints.archiveLesson(selected.id, lesson.id), { method: "DELETE" });
      flashSuccess("Lesson archived.");
      await load(selected.id);
    } catch (error) {
      flashError(studioMessage(error));
    } finally {
      setBusy(false);
    }
  }

  async function moveLesson(lesson: StudioLesson, delta: -1 | 1) {
    if (!selected || busy) return;
    const movingCourseId = selected.id;
    const ordered = [...selected.videos].sort((a, b) => a.order - b.order);
    const index = ordered.findIndex((item) => item.id === lesson.id);
    const next = moveItem(ordered, index, delta);
    if (next.every((item, i) => item.id === ordered[i].id)) return;
    setBusy(true);
    const syllabusBefore = selected.syllabusMarkdown ?? "";
    try {
      const updated = await apiClient.request<StudioCourse>(endpoints.reorderLessons(movingCourseId), {
        method: "PUT",
        body: JSON.stringify({ lessonIds: next.map((item) => item.id) }),
      });
      setCourses((prev) => prev.map((c) => (c.id === movingCourseId ? updated : c)));
      if (selectedIdRef.current === movingCourseId) {
        const syllabusAfter = updated.syllabusMarkdown ?? "";
        setCourseForm((form) =>
          form.syllabusMarkdown === syllabusBefore ? { ...form, syllabusMarkdown: syllabusAfter } : form
        );
        setBaseCourseForm((base) => ({ ...base, syllabusMarkdown: syllabusAfter }));
      }
    } catch (error) {
      flashError(studioMessage(error));
      await load(selectedIdRef.current);
    } finally {
      setBusy(false);
    }
  }

  async function togglePublish(lesson: StudioLesson) {
    if (!selected || busy) return;
    setBusy(true);
    try {
      await apiClient.request(endpoints.updateLesson(selected.id, lesson.id), {
        method: "PATCH",
        body: JSON.stringify({ isPublished: !lesson.isPublished }),
      });
      flashSuccess(lesson.isPublished ? "Lesson moved back to drafts." : "Lesson published.");
      await load(selected.id);
    } catch (error) {
      flashError(studioMessage(error));
    } finally {
      setBusy(false);
    }
  }

  const publishedLessonCount = selected ? selected.videos.filter((v) => v.isPublished).length : 0;

  return (
    <main className="admin-page">
      <div className="admin-shell">
        <header className="admin-header">
          <div>
            <span className="eyebrow">{isAdmin ? "Un BookStep / Admin" : "Un BookStep / Mentor Studio"}</span>
            <h1>{isAdmin ? "Course studio." : "Your courses."}</h1>
            <p>
              {isAdmin
                ? "Manage courses, mentors, lessons, publishing and start dates."
                : "Create draft courses, write lessons, upload diagrams, and publish when ready."}
            </p>
          </div>
          <div className="admin-account">
            {isAdmin ? (
              <Link href="/admin/ai" className="admin-ai-nav-btn">
                AI Assistant
              </Link>
            ) : null}
            <span>{userEmail}</span>
            <Link href="/courses">
              View site <ExternalLink size={13} />
            </Link>
          </div>
        </header>

        {message ? (
          <div className={`admin-toast admin-toast-${messageType}`} role="alert">
            <span>{message}</span>
            {messageType === "error" && (
              <button
                type="button"
                onClick={() => setMessage("")}
                aria-label="Dismiss"
                style={{ marginLeft: "auto", background: "none", border: "none", cursor: "pointer", opacity: 0.7, fontSize: 16 }}
              >
                ✕
              </button>
            )}
          </div>
        ) : null}

        {isAdmin ? (
          <>
            <div className="admin-overview">
              {[
                ["Courses", overview?.counts?.courses ?? 0],
                ["Published", overview?.counts?.publishedCourses ?? 0],
                ["Lessons", overview?.counts?.videos ?? 0],
                ["Learners", overview?.counts?.users ?? 0],
                ["Questions", overview?.counts?.posts ?? 0],
                ["Completed", overview?.counts?.completions ?? 0],
              ].map(([label, value]) => (
                <div className="admin-stat-card" key={label as string}>
                  <span>{label}</span>
                  <strong>{value as number}</strong>
                </div>
              ))}
            </div>

            <div className="flex flex-wrap items-center gap-2 mt-6 mb-6 border-b border-[var(--line-soft)] pb-4">
              <button
                type="button"
                onClick={() => void switchAdminTab("courses")}
                className={`rounded-full px-5 py-2 text-sm font-semibold transition-all ${
                  adminTab === "courses"
                    ? "bg-[var(--ink)] text-[var(--bg)] shadow-xs"
                    : "text-muted hover:text-ink hover:bg-[var(--nav-hover)]"
                }`}
              >
                Course Studio
              </button>
              <button
                type="button"
                onClick={() => void switchAdminTab("mentors")}
                className={`rounded-full px-5 py-2 text-sm font-semibold transition-all ${
                  adminTab === "mentors"
                    ? "bg-[var(--ink)] text-[var(--bg)] shadow-xs"
                    : "text-muted hover:text-ink hover:bg-[var(--nav-hover)]"
                }`}
              >
                Mentor Applications
              </button>
              <button
                type="button"
                onClick={() => void switchAdminTab("reviews")}
                className={`rounded-full px-5 py-2 text-sm font-semibold transition-all ${
                  adminTab === "reviews"
                    ? "bg-[var(--ink)] text-[var(--bg)] shadow-xs"
                    : "text-muted hover:text-ink hover:bg-[var(--nav-hover)]"
                }`}
              >
                Reviews
              </button>
            </div>
          </>
        ) : null}

        {isAdmin && adminTab === "mentors" ? (
          <MentorApplicationsManager />
        ) : isAdmin && adminTab === "reviews" ? (
          <ReviewsModeration />
        ) : (
          <div className="admin-layout" data-editing={Boolean(editor && selected) || undefined}>
            <aside className="admin-course-list">
              <div className="admin-list-head">
                <span>Courses</span>
                <button
                  type="button"
                  className="admin-icon-button"
                  onClick={() => void startCreateCourse()}
                  aria-label="Add course"
                >
                  <Plus size={16} />
                </button>
              </div>
              {loading ? (
                <div className="admin-muted">Loading…</div>
              ) : courses.length === 0 ? (
                <div className="admin-muted" style={{ padding: "12px 6px" }}>
                  No courses yet. Click + to create one.
                </div>
              ) : (
                courses.map((course) => (
                  <button
                    key={course.id}
                    type="button"
                    className={`admin-course-item${selectedId === course.id && !newCourse ? " active" : ""}`}
                    onClick={() => void selectCourse(course.id)}
                  >
                    <span className="admin-course-monogram">
                      {Array.from(course.title).slice(0, 2).join("").toUpperCase()}
                    </span>
                    <span>
                      <strong>{course.title}</strong>
                      <small>
                        {FORMAT_LABEL[(course.format ?? "both") as CourseFormat]} · {course.videoCount}{" "}
                        {course.videoCount === 1 ? "lesson" : "lessons"}
                        {!course.isPublished ? " · Draft" : ""}
                      </small>
                    </span>
                  </button>
                ))
              )}
            </aside>

            <section className="admin-editor">
              {editor && selected ? (
                <LessonEditor
                  key={editor.lesson?.id ?? `new-${editor.kind}`}
                  mode={mode}
                  course={{
                    id: selected.id,
                    slug: selected.slug,
                    format: (selected.format ?? "both") as CourseFormat,
                    isPublished: selected.isPublished,
                  }}
                  lessons={[...selected.videos].sort((a, b) => a.order - b.order)}
                  lesson={editor.lesson}
                  newKind={editor.kind}
                  onClose={() => {
                    lessonDirtyRef.current = false;
                    setEditor(null);
                  }}
                  onDirtyChange={handleLessonDirtyChange}
                  onSaved={() => void load(selected.id)}
                />
              ) : (
                <>
                  <div className="admin-editor-head">
                    <div>
                      <span className="eyebrow">{newCourse ? "New course" : "Course settings"}</span>
                      <h2>{newCourse ? "Create a course" : selected?.title ?? "Select or create a course"}</h2>
                    </div>
                    {!newCourse && selected ? (
                      <button type="button" className="admin-danger" onClick={archiveCourse} disabled={busy}>
                        <Archive size={14} /> Archive course
                      </button>
                    ) : null}
                  </div>

                  {selected || newCourse ? (
                    <>
                      <div className="admin-form-grid">
                        <label>
                          Title
                          <input
                            value={courseForm.title}
                            onChange={(e) => {
                              const title = e.target.value;
                              setCourseForm((prev) => ({
                                ...prev,
                                title,
                                ...(newCourse && !courseSlugTouched ? { slug: slugifyTitle(title) } : {}),
                              }));
                            }}
                            placeholder="MERN Stack"
                          />
                        </label>
                        <label>
                          Address (slug)
                          <input
                            value={courseForm.slug}
                            onChange={(e) => {
                              setCourseSlugTouched(true);
                              setCourseForm((prev) => ({ ...prev, slug: cleanTypedSlug(e.target.value) }));
                            }}
                            placeholder="mern-stack"
                          />
                          {!newCourse ? (
                            <small className="studio-hint">Changing this breaks existing links to the course.</small>
                          ) : null}
                        </label>
                        <fieldset className="studio-types">
                          <legend>Course type</legend>
                          {([
                            ["video", "Video course", "Every lesson is a YouTube video, with optional notes under it."],
                            ["written", "Written tutorial", "Every lesson is an article. Students read it chapter by chapter, like documentation."],
                            ["both", "Video + written", "Mix video lessons and written lessons in one course."],
                          ] as const).map(([value, label, hint]) => (
                            <label key={value} className="studio-type">
                              <input
                                type="radio"
                                name="course-format"
                                value={value}
                                checked={courseForm.format === value}
                                onChange={() => setCourseForm((prev) => ({ ...prev, format: value }))}
                              />
                              <span>
                                <strong>{label}</strong>
                                <small>{hint}</small>
                              </span>
                            </label>
                          ))}
                        </fieldset>
                        <label className="wide">
                          Tagline
                          <input
                            value={courseForm.tagline}
                            onChange={(e) => setCourseForm((prev) => ({ ...prev, tagline: e.target.value }))}
                          />
                        </label>
                        <label>
                          Description
                          <textarea
                            rows={5}
                            value={courseForm.description}
                            onChange={(e) => setCourseForm((prev) => ({ ...prev, description: e.target.value }))}
                          />
                        </label>
                        {courseForm.format !== "written" ? (
                          <label>
                            Playlist URL
                            <input
                              value={courseForm.playlistUrl}
                              onChange={(e) => setCourseForm((prev) => ({ ...prev, playlistUrl: e.target.value }))}
                              placeholder="https://www.youtube.com/playlist?..."
                            />
                          </label>
                        ) : null}
                        {isAdmin ? (
                          <label>
                            Assigned mentor
                            <select
                              value={courseForm.mentorId}
                              onChange={(e) => setCourseForm((prev) => ({ ...prev, mentorId: e.target.value }))}
                            >
                              <option value="">Unassigned (Platform)</option>
                              {mentors.map((mentor) => (
                                <option key={mentor.id} value={mentor.id}>
                                  {mentor.name} — {mentor.title}
                                </option>
                              ))}
                            </select>
                          </label>
                        ) : null}
                        <label>
                          Start date
                          <input
                            type="date"
                            value={courseForm.startDate}
                            onChange={(e) => setCourseForm((prev) => ({ ...prev, startDate: e.target.value }))}
                          />
                        </label>
                        <label>
                          Language
                          <input
                            value={courseForm.language}
                            onChange={(e) => setCourseForm((prev) => ({ ...prev, language: e.target.value }))}
                            placeholder="Hindi"
                          />
                        </label>
                        {isAdmin ? (
                          <label>
                            Display order
                            <input
                              type="number"
                              min="0"
                              value={courseForm.order}
                              onChange={(e) => setCourseForm((prev) => ({ ...prev, order: Number(e.target.value) }))}
                            />
                          </label>
                        ) : null}
                        <label className="admin-publish-toggle">
                          <span>Published</span>
                          <input
                            type="checkbox"
                            checked={courseForm.isPublished}
                            onChange={(e) => setCourseForm((prev) => ({ ...prev, isPublished: e.target.checked }))}
                            disabled={!isAdmin && (newCourse || publishedLessonCount === 0)}
                          />
                          {!isAdmin && (newCourse || publishedLessonCount === 0) ? (
                            <small className="studio-hint">
                              Create your draft course and publish at least 1 lesson first to make this course live.
                            </small>
                          ) : null}
                        </label>
                      </div>

                      <button type="button" className="admin-primary" onClick={saveCourse} disabled={saving}>
                        <Save size={15} /> {saving ? "Saving…" : newCourse ? "Create draft course" : "Save course"}
                      </button>

                      {!newCourse && selected ? (
                        <CourseReadiness
                          key={selected.id}
                          title={courseForm.title}
                          tagline={courseForm.tagline}
                          description={courseForm.description}
                          lessons={selected.videos.map((v) => ({
                            order: v.order,
                            title: v.title,
                            isPublished: v.isPublished,
                            notesMarkdown: v.hasNotes ?? Boolean(v.notesMarkdown?.trim()) ? "(has text)" : "",
                          }))}
                          syllabusMarkdown={courseForm.syllabusMarkdown}
                        />
                      ) : null}

                      {!newCourse && selected ? (
                        <LessonList
                          course={{
                            slug: selected.slug,
                            format: (selected.format ?? "both") as CourseFormat,
                            isPublished: selected.isPublished,
                          }}
                          lessons={[...selected.videos].sort((a, b) => a.order - b.order)}
                          busy={busy}
                          onAdd={startNewLesson}
                          onEdit={editLesson}
                          onDelete={deleteLesson}
                          onMove={moveLesson}
                          onTogglePublish={togglePublish}
                        />
                      ) : null}

                      {!newCourse && selected ? (
                        <SyllabusEditor
                          key={selected.id}
                          value={courseForm.syllabusMarkdown}
                          onChange={(syllabusMarkdown) => setCourseForm((prev) => ({ ...prev, syllabusMarkdown }))}
                          onSave={saveCourse}
                          saving={saving}
                          courseTitle={courseForm.title || "Course"}
                          lessons={lessonRefs}
                        />
                      ) : null}
                    </>
                  ) : (
                    <div className="admin-empty">
                      <span>
                        {courses.length === 0 ? "Click + in the left panel to create your first course." : "Select a course or create one."}
                      </span>
                    </div>
                  )}
                </>
              )}
            </section>
          </div>
        )}

        {isAdmin ? (
          <section className="admin-audit-card">
            <div className="admin-section-head">
              <div>
                <span className="eyebrow">Security trail</span>
                <h3>Recent admin activity</h3>
              </div>
              <span className="admin-audit-note">Every change is logged.</span>
            </div>
            <div className="admin-audit-list">
              {overview?.activity?.length ? (
                overview.activity.map((event) => (
                  <div className="admin-audit-row" key={event.id}>
                    <span className={`admin-audit-action ${auditActionTone(event.action)}`} title={event.action}>
                      {event.action}
                    </span>
                    <strong>{event.summary}</strong>
                    <time dateTime={event.createdAt}>{parseApiDate(event.createdAt).toLocaleString()}</time>
                  </div>
                ))
              ) : (
                <div className="admin-empty">No admin activity yet.</div>
              )}
            </div>
          </section>
        ) : null}
      </div>

      {isAdmin && !(editor && selected) ? <AiFloatingButton adminEmail={userEmail} /> : null}
    </main>
  );
}
