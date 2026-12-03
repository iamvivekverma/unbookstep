"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { Plus, Save, Trash2, ExternalLink } from "lucide-react";
import AiFloatingButton from "./AiFloatingButton";
import SyllabusEditor from "./SyllabusEditor";
import CourseReadiness from "./CourseReadiness";
import MentorApplicationsManager from "./MentorApplicationsManager";
import ReviewsModeration from "./ReviewsModeration";
import apiClient, { ApiClientError } from "@/api/client";
import { useConfirm } from "./ConfirmDialog";
import { parseApiDate } from "@/lib/date";
import LessonEditor from "./admin/LessonEditor";
import LessonList from "./admin/LessonList";
import { moveItem, type LessonKind, type StudioLesson } from "@/lib/admin/lesson-form";
import { studioMessage } from "@/lib/admin/studio-errors";

type Video = StudioLesson;

type CourseFormat = "video" | "written" | "both";

type Course = {
  id: string;
  slug: string;
  title: string;
  tagline: string;
  description: string;
  playlistUrl: string | null;
  startDate: string | null;
  isPublished: boolean;
  order: number;
  videoCount: number;
  language: string | null;
  format?: CourseFormat | null;
  syllabusMarkdown: string | null;
  videos: Video[];
};

const emptyCourse = {
  slug: "",
  title: "",
  tagline: "",
  description: "",
  playlistUrl: "",
  startDate: "",
  order: 0,
  isPublished: true,
  language: "",
  format: "video" as CourseFormat,
  syllabusMarkdown: "",
};

const FORMAT_LABEL: Record<CourseFormat, string> = { video: "Video course", written: "Written tutorial", both: "Video + written" };


export default function AdminPanel({ adminEmail }: { adminEmail: string }) {
  const confirmDialog = useConfirm();
  const [adminTab, setAdminTab] = useState<"courses" | "mentors" | "reviews">("courses");
  const [courses, setCourses] = useState<Course[]>([]);
  const [selectedId, setSelectedId] = useState("");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState("");
  const [messageType, setMessageType] = useState<"success" | "error">("success");
  const [courseForm, setCourseForm] = useState(emptyCourse);
  const [newCourse, setNewCourse] = useState(false);
  // The lesson being written or edited (null: the list is showing).
  const [editor, setEditor] = useState<{ lesson: Video | null; kind: LessonKind } | null>(null);
  const [busy, setBusy] = useState(false);
  const [overview, setOverview] = useState<{ counts: Record<string, number>; activity: Array<{ id: string; action: string; entityType: string; summary: string; createdAt: string }> } | null>(null);

  const selected = useMemo(
    () => courses.find((course) => course.id === selectedId) ?? null,
    [courses, selectedId]
  );
  const lessonRefs = useMemo(
    () => (selected?.videos ?? []).map((v) => ({ order: v.order, title: v.title, hasNotes: v.hasNotes ?? Boolean(v.notesMarkdown?.trim()) })),
    [selected]
  );

  async function load(): Promise<Course[]> {
    setLoading(true);
    try {
      const data = await apiClient.request<{ courses: Course[]; overview: NonNullable<typeof overview> }>("/admin/courses");
      setCourses(data.courses ?? []);
      setOverview(data.overview ?? null);
      const savedCourseId = typeof window !== "undefined" ? sessionStorage.getItem("unbookstep:admin:selectedCourseId") : null;
      const matched = data.courses?.find((course) => course.id === savedCourseId);
      const target = matched || data.courses?.[0];
      if (target && !selectedId) setSelectedId(target.id);
      return data.courses ?? [];
    } catch (error) {
      flashError(error instanceof ApiClientError ? error.message : "Unable to load courses.");
      return [];
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => { load(); }, []);

  useEffect(() => {
    if (selectedId && typeof window !== "undefined") {
      sessionStorage.setItem("unbookstep:admin:selectedCourseId", selectedId);
    }
  }, [selectedId]);

  // Fill the form when a different course is chosen. NOT on every reload of the list: saving or deleting a lesson
  // reloads the list, and resetting here would throw away anything typed in the course form and the syllabus.
  useEffect(() => {
    if (!selected) return;
    setCourseForm({
      slug: selected.slug,
      title: selected.title,
      tagline: selected.tagline,
      description: selected.description,
      playlistUrl: selected.playlistUrl ?? "",
      startDate: selected.startDate ?? "",
      order: selected.order,
      isPublished: selected.isPublished,
      language: selected.language ?? "",
      format: (selected.format ?? "both") as CourseFormat,
      syllabusMarkdown: selected.syllabusMarkdown ?? "",
    });
    setEditor(null);
  }, [selected?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  function flashSuccess(text: string) {
    setMessageType("success");
    setMessage(text);
    window.setTimeout(() => setMessage(""), 4000);
  }

  function flashError(text: string) {
    setMessageType("error");
    setMessage(text); // stays until dismissed — admin must read it
  }

  async function saveCourse() {
    setSaving(true);
    const wasNew = newCourse;
    const url = wasNew ? "/admin/courses" : `/admin/courses/${selectedId}`;
    const method = wasNew ? "POST" : "PATCH";
    try {
      const data = await apiClient.request<{ course: Course }>(url, {
        method,
        body: JSON.stringify({
          ...courseForm,
          playlistUrl: courseForm.format === "written" ? null : courseForm.playlistUrl.trim() || null,
          startDate: courseForm.startDate || null,
          // An empty language is left out: a new course gets the default, an existing one keeps what it has.
          ...(courseForm.language.trim() ? { language: courseForm.language.trim() } : { language: undefined }),
          syllabusMarkdown: courseForm.syllabusMarkdown.trim() || null,
        }),
      });
      flashSuccess(wasNew ? "Course created." : "Course saved.");
      setNewCourse(false);
      await load();
      if (wasNew) setSelectedId(data.course.id);
    } catch (error) {
      flashError(studioMessage(error));
    } finally {
      setSaving(false);
    }
  }

  async function deleteCourse() {
    if (!selected) return;
    const ok = await confirmDialog({
      title: "Archive this course?",
      message: `“${selected.title}” will disappear from the site. Its lessons and students' progress are kept.`,
      confirmText: "Archive",
      danger: true,
    });
    if (!ok) return;
    try {
      await apiClient.request(`/admin/courses/${selected.id}`, { method: "DELETE" });
      setSelectedId("");
      setNewCourse(false);
      flashSuccess("Course archived and removed from the public catalogue.");
      await load();
    } catch (error) {
      flashError(error instanceof ApiClientError ? error.message : "Could not archive course.");
    }
  }

  function startNewLesson(kind: LessonKind) {
    setEditor({ lesson: null, kind });
  }

  async function editLesson(summary: Video) {
    // The dashboard list leaves out the text, so load the full lesson first.
    // Never open the editor with blank text: saving it would wipe the lesson.
    try {
      const { lesson } = await apiClient.request<{ lesson: Video }>(`/admin/lessons/${summary.id}`);
      setEditor({ lesson, kind: lesson.kind });
    } catch (error) {
      flashError(studioMessage(error));
    }
  }

  async function deleteLesson(lesson: Video) {
    const ok = await confirmDialog({
      title: "Archive this lesson?",
      message: `“${lesson.title}” will be removed from the course. The other lessons keep their numbers.`,
      confirmText: "Archive",
      danger: true,
    });
    if (!ok) return;
    try {
      await apiClient.request(`/admin/lessons/${lesson.id}`, { method: "DELETE" });
      flashSuccess("Lesson archived.");
      await load();
    } catch (error) {
      flashError(studioMessage(error));
    }
  }

  async function moveLesson(lesson: Video, delta: -1 | 1) {
    if (!selected) return;
    const ordered = [...selected.videos].sort((a, b) => a.order - b.order);
    const index = ordered.findIndex((item) => item.id === lesson.id);
    const next = moveItem(ordered, index, delta);
    if (next.every((item, i) => item.id === ordered[i].id)) return;
    setBusy(true);
    const syllabusBefore = selected.syllabusMarkdown ?? "";
    try {
      await apiClient.request(`/admin/courses/${selected.id}/lessons/order`, { method: "PUT", body: JSON.stringify({ lessonIds: next.map((item) => item.id) }) });
      const fresh = await load();
      // Moving a lesson renumbers it, and the server rewrites the syllabus links to follow. Show that, unless the syllabus box has unsaved edits.
      const syllabusAfter = fresh.find((course) => course.id === selected.id)?.syllabusMarkdown ?? "";
      setCourseForm((form) => (form.syllabusMarkdown === syllabusBefore ? { ...form, syllabusMarkdown: syllabusAfter } : form));
    } catch (error) {
      flashError(studioMessage(error));
      await load();
    } finally {
      setBusy(false);
    }
  }

  async function togglePublish(lesson: Video) {
    setBusy(true);
    try {
      await apiClient.request(`/admin/lessons/${lesson.id}`, { method: "PATCH", body: JSON.stringify({ isPublished: !lesson.isPublished }) });
      flashSuccess(lesson.isPublished ? "Lesson moved back to drafts." : "Lesson published.");
      await load();
    } catch (error) {
      flashError(studioMessage(error));
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="admin-page">
      <div className="admin-shell">
        <header className="admin-header">
          <div>
            <span className="eyebrow">Un BookStep / Admin</span>
            <h1>Course studio.</h1>
            <p>Manage courses, lessons, publishing and start dates.</p>
          </div>
          <div className="admin-account">
            <Link href="/admin/ai" className="admin-ai-nav-btn">
              AI Assistant
            </Link>
            <span>{adminEmail}</span>
            <Link href="/courses">View site <ExternalLink size={13} /></Link>
          </div>
        </header>

        {message ? (
          <div className={`admin-toast admin-toast-${messageType}`} role="alert">
            <span>{message}</span>
            {messageType === "error" && (
              <button type="button" onClick={() => setMessage("")} aria-label="Dismiss" style={{ marginLeft: "auto", background: "none", border: "none", cursor: "pointer", opacity: 0.7, fontSize: 16 }}>✕</button>
            )}
          </div>
        ) : null}

        <div className="admin-overview">
          {[
            ["Courses", overview?.counts?.courses ?? 0],
            ["Published", overview?.counts?.publishedCourses ?? 0],
            ["Lessons", overview?.counts?.videos ?? 0],
            ["Learners", overview?.counts?.users ?? 0],
            ["Questions", overview?.counts?.posts ?? 0],
            ["Completed", overview?.counts?.completions ?? 0],
          ].map(([label, value]) => (
            <div className="admin-stat-card" key={label as string}><span>{label}</span><strong>{value as number}</strong></div>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-2 mt-6 mb-6 border-b border-[var(--line-soft)] pb-4">
          <button
            type="button"
            onClick={() => setAdminTab("courses")}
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
            onClick={() => setAdminTab("mentors")}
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
            onClick={() => setAdminTab("reviews")}
            className={`rounded-full px-5 py-2 text-sm font-semibold transition-all ${
              adminTab === "reviews"
                ? "bg-[var(--ink)] text-[var(--bg)] shadow-xs"
                : "text-muted hover:text-ink hover:bg-[var(--nav-hover)]"
            }`}
          >
            Reviews
          </button>
        </div>

        {adminTab === "mentors" ? (
          <MentorApplicationsManager />
        ) : adminTab === "reviews" ? (
          <ReviewsModeration />
        ) : (
          <div className="admin-layout" data-editing={Boolean(editor && selected) || undefined}>
          <aside className="admin-course-list">
            <div className="admin-list-head">
              <span>Courses</span>
              <button type="button" className="admin-icon-button" onClick={() => { setNewCourse(true); setSelectedId(""); setCourseForm(emptyCourse); }} aria-label="Add course"><Plus size={16} /></button>
            </div>
            {loading ? <div className="admin-muted">Loading…</div> : courses.map((course) => (
              <button key={course.id} type="button" className={`admin-course-item${selectedId === course.id && !newCourse ? " active" : ""}`} onClick={() => { setNewCourse(false); setSelectedId(course.id); }}>
                <span className="admin-course-monogram">{Array.from(course.title).slice(0, 2).join("").toUpperCase()}</span>
                <span><strong>{course.title}</strong><small>{FORMAT_LABEL[(course.format ?? "both") as CourseFormat]} · {course.videoCount} {course.videoCount === 1 ? "lesson" : "lessons"}</small></span>
              </button>
            ))}
          </aside>

          <section className="admin-editor">
            {editor && selected ? (
              <LessonEditor
                key={editor.lesson?.id ?? `new-${editor.kind}`}
                course={{ id: selected.id, slug: selected.slug, format: (selected.format ?? "both") as CourseFormat, isPublished: selected.isPublished }}
                lessons={[...selected.videos].sort((a, b) => a.order - b.order)}
                lesson={editor.lesson}
                newKind={editor.kind}
                onClose={() => setEditor(null)}
                onSaved={() => void load()}
              />
            ) : (
            <>
            <div className="admin-editor-head">
              <div><span className="eyebrow">{newCourse ? "New course" : "Course settings"}</span><h2>{newCourse ? "Create a course" : selected?.title ?? "Select a course"}</h2></div>
              {!newCourse && selected ? <button type="button" className="admin-danger" onClick={deleteCourse}><Trash2 size={14} /> Delete course</button> : null}
            </div>

            {(selected || newCourse) ? (
              <>
                <div className="admin-form-grid">
                  <label>Title<input value={courseForm.title} onChange={(e) => setCourseForm({ ...courseForm, title: e.target.value })} placeholder="MERN Stack" /></label>
                  <label>Address (slug)<input value={courseForm.slug} onChange={(e) => setCourseForm({ ...courseForm, slug: e.target.value.toLowerCase().replace(/\s+/g, "-") })} placeholder="mern-stack" />{!newCourse ? <small className="studio-hint">Changing this breaks links to the course.</small> : null}</label>
                  <fieldset className="studio-types">
                    <legend>Course type</legend>
                    {([
                      ["video", "Video course", "Every lesson is a YouTube video, with optional notes under it."],
                      ["written", "Written tutorial", "Every lesson is an article. Students read it chapter by chapter, like documentation."],
                      ["both", "Video + written", "Mix video lessons and written lessons in one course."],
                    ] as const).map(([value, label, hint]) => (
                      <label key={value} className="studio-type">
                        <input type="radio" name="course-format" value={value} checked={courseForm.format === value} onChange={() => setCourseForm({ ...courseForm, format: value })} />
                        <span><strong>{label}</strong><small>{hint}</small></span>
                      </label>
                    ))}
                  </fieldset>
                  <label className="wide">Tagline<input value={courseForm.tagline} onChange={(e) => setCourseForm({ ...courseForm, tagline: e.target.value })} /></label>
                  <label>Description<textarea rows={5} value={courseForm.description} onChange={(e) => setCourseForm({ ...courseForm, description: e.target.value })} /></label>
                  {courseForm.format !== "written" ? <label>Playlist URL<input value={courseForm.playlistUrl} onChange={(e) => setCourseForm({ ...courseForm, playlistUrl: e.target.value })} placeholder="https://www.youtube.com/playlist?..." /></label> : null}
                  <label>Start date<input type="date" value={courseForm.startDate} onChange={(e) => setCourseForm({ ...courseForm, startDate: e.target.value })} /></label>
                  <label>Language<input value={courseForm.language} onChange={(e) => setCourseForm({ ...courseForm, language: e.target.value })} placeholder="Hindi" /></label>
                  <label>Display order<input type="number" min="0" value={courseForm.order} onChange={(e) => setCourseForm({ ...courseForm, order: Number(e.target.value) })} /></label>
                  <label className="admin-publish-toggle"><span>Published</span><input type="checkbox" checked={courseForm.isPublished} onChange={(e) => setCourseForm({ ...courseForm, isPublished: e.target.checked })} /></label>
                </div>
                <button type="button" className="admin-primary" onClick={saveCourse} disabled={saving}><Save size={15} /> {saving ? "Saving…" : "Save course"}</button>

                {!newCourse && selected ? (
                  <CourseReadiness
                    title={courseForm.title}
                    tagline={courseForm.tagline}
                    description={courseForm.description}
                    lessons={selected.videos.map((v) => ({ order: v.order, title: v.title, notesMarkdown: v.hasNotes ?? Boolean(v.notesMarkdown?.trim()) ? "(has text)" : "" }))}
                    syllabusMarkdown={courseForm.syllabusMarkdown}
                  />
                ) : null}

                {!newCourse ? (
                  <SyllabusEditor
                    value={courseForm.syllabusMarkdown}
                    onChange={(syllabusMarkdown) => setCourseForm({ ...courseForm, syllabusMarkdown })}
                    onSave={saveCourse}
                    saving={saving}
                    courseTitle={courseForm.title || "Course"}
                    lessons={lessonRefs}
                  />
                ) : null}

                {!newCourse && selected ? (
                  <LessonList
                    course={{ slug: selected.slug, format: (selected.format ?? "both") as CourseFormat, isPublished: selected.isPublished }}
                    lessons={[...selected.videos].sort((a, b) => a.order - b.order)}
                    busy={busy}
                    onAdd={startNewLesson}
                    onEdit={editLesson}
                    onDelete={deleteLesson}
                    onMove={moveLesson}
                    onTogglePublish={togglePublish}
                  />
                ) : null}
              </>
            ) : <div className="admin-empty"><span>Select a course or create one.</span></div>}
            </>
            )}
          </section>
        </div>
        )}

        <section className="admin-audit-card">
          <div className="admin-section-head">
            <div><span className="eyebrow">Security trail</span><h3>Recent admin activity</h3></div>
            <span className="admin-audit-note">Every change is logged.</span>
          </div>
          <div className="admin-audit-list">
            {overview?.activity?.length ? overview.activity.map((event) => (
              <div className="admin-audit-row" key={event.id}>
                <span className={`admin-audit-action ${event.action}`}>{event.action}</span>
                <strong>{event.summary}</strong>
                <time>{parseApiDate(event.createdAt).toLocaleString()}</time>
              </div>
            )) : <div className="admin-empty">No admin activity yet.</div>}
          </div>
        </section>
      </div>

      {/* Hide floating corner launcher during lesson editing so it never covers details fields */}
      {!(editor && selected) ? <AiFloatingButton adminEmail={adminEmail} /> : null}
    </main>
  );
}
