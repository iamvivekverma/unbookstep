"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { Plus, Save, Archive, ExternalLink, Eye, Send, RotateCcw, Lock, Unlock, Search } from "lucide-react";
import AiFloatingButton from "../AiFloatingButton";
import SyllabusEditor from "../SyllabusEditor";
import CourseReadiness from "../CourseReadiness";
import MentorApplicationsManager from "../MentorApplicationsManager";
import ReviewsModeration from "../ReviewsModeration";
import MentorProfileEditor from "./MentorProfileEditor";
import CoursePreviewModal from "./CoursePreviewModal";
import apiClient, { ApiClientError } from "@/api/client";
import { useConfirm } from "../ConfirmDialog";
import { parseApiDate } from "@/lib/date";
import { serverFieldErrors } from "@/lib/api-errors";
import LessonEditor from "../admin/LessonEditor";
import LessonList from "../admin/LessonList";
import { ago, clearCourseDraft, courseDraftKey, moveItem, readCourseDraft, writeCourseDraft, type LessonKind, type StudioLesson } from "@/lib/admin/lesson-form";
import { SLUG_PATTERN, slugifyTitle } from "@/lib/admin/slug";
import { studioMessage } from "@/lib/admin/studio-errors";

export type StudioMode = "admin" | "mentor";
export type CourseFormat = "video" | "written" | "both";
export type CourseReviewStatus = "draft" | "in_review" | "changes_requested" | "approved";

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
  mentorName?: string | null;
  mentorSlug?: string | null;
  startDate: string | null;
  isPublished: boolean;
  reviewStatus?: CourseReviewStatus;
  submittedForReviewAt?: string | null;
  reviewedAt?: string | null;
  reviewNote?: string | null;
  lockedByAdmin?: boolean;
  lockReason?: string | null;
  archivedAt?: string | null;
  createdAt?: string | null;
  updatedAt?: string | null;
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

const REVIEW_STATUS_LABEL: Record<CourseReviewStatus, string> = {
  draft: "Draft",
  in_review: "In Review",
  changes_requested: "Changes Requested",
  approved: "Approved",
};

function cleanTypedSlug(value: string): string {
  return value.toLowerCase().replace(/[^a-z0-9\s-]/g, "").replace(/\s+/g, "-");
}

function normalizeOptionalUrl(value: string): string {
  const trimmed = value.trim();
  if (!trimmed) return "";
  if (/^https?:\/\//i.test(trimmed)) return trimmed;
  if (/^[a-z0-9.-]+\.[a-z]{2,}/i.test(trimmed)) return `https://${trimmed}`;
  return trimmed;
}

function auditActionTone(action: string): "create" | "update" | "delete" {
  const lower = action.toLowerCase();
  if (/(create|approve|publish|restore|unlock)/.test(lower)) return "create";
  if (/(delete|reject|archive|remove|lock|suspend)/.test(lower)) return "delete";
  return "update";
}

function studioEndpoints(mode: StudioMode) {
  if (mode === "admin") {
    return {
      list: "/admin/courses",
      createCourse: "/admin/courses",
      updateCourse: (courseId: string) => `/admin/courses/${courseId}`,
      archiveCourse: (courseId: string) => `/admin/courses/${courseId}`,
      restoreCourse: (courseId: string) => `/admin/courses/${courseId}/restore`,
      reviewCourse: (courseId: string) => `/admin/courses/${courseId}/review`,
      submitReview: (courseId: string) => `/courses/mine/${courseId}/submit-review`,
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
    restoreCourse: (courseId: string) => `/courses/mine/${courseId}/restore`,
    reviewCourse: null,
    submitReview: (courseId: string) => `/courses/mine/${courseId}/submit-review`,
    getLesson: (courseId: string, lessonId: string) => `/courses/mine/${courseId}/lessons/${lessonId}`,
    updateLesson: (courseId: string, lessonId: string) => `/courses/mine/${courseId}/lessons/${lessonId}`,
    archiveLesson: (courseId: string, lessonId: string) => `/courses/mine/${courseId}/lessons/${lessonId}`,
    reorderLessons: (courseId: string) => `/courses/mine/${courseId}/lessons/order`,
  };
}

type CourseFilter = "active" | "in_review" | "published" | "drafts" | "archived";

export default function CourseStudio({ mode, userEmail }: { mode: StudioMode; userEmail: string }) {
  const isAdmin = mode === "admin";
  const endpoints = useMemo(() => studioEndpoints(mode), [mode]);
  const storageKey = isAdmin ? "unbookstep:admin:selectedCourseId" : "unbookstep:mentor:selectedCourseId";
  const confirmDialog = useConfirm();

  const [adminTab, setAdminTab] = useState<"courses" | "mentors" | "reviews">("courses");
  const [mentorTab, setMentorTab] = useState<"courses" | "profile">("courses");
  const [courseFilter, setCourseFilter] = useState<CourseFilter>("active");
  const [courseSearch, setCourseSearch] = useState("");
  const [courses, setCourses] = useState<StudioCourse[]>([]);
  const [mentors, setMentors] = useState<MentorOption[]>([]);
  const [selectedId, setSelectedId] = useState("");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState("");
  const [messageType, setMessageType] = useState<"success" | "error">("success");
  const [courseForm, setCourseForm] = useState<CourseFormState>(EMPTY_COURSE_FORM);
  const [baseCourseForm, setBaseCourseForm] = useState<CourseFormState>(EMPTY_COURSE_FORM);
  const [courseErrors, setCourseErrors] = useState<Record<string, string>>({});
  const [restorableDraft, setRestorableDraft] = useState<{ form: CourseFormState; savedAt: number } | null>(null);
  const [courseSlugTouched, setCourseSlugTouched] = useState(false);
  const [newCourse, setNewCourse] = useState(false);
  const [previewOpen, setPreviewOpen] = useState(false);
  const [reviewActionMode, setReviewActionMode] = useState<"request_changes" | "lock" | null>(null);
  const [reviewNoteInput, setReviewNoteInput] = useState("");
  const [editor, setEditor] = useState<{ lesson: StudioLesson | null; kind: LessonKind } | null>(null);
  const [busy, setBusy] = useState(false);
  const [overview, setOverview] = useState<{
    counts: Record<string, number>;
    activity: Array<{
      id: string;
      action: string;
      entityType: string;
      summary: string;
      actorRole?: string | null;
      actorEmail?: string | null;
      actorName?: string | null;
      createdAt: string;
    }>;
  } | null>(null);

  const selectedIdRef = useRef(selectedId);
  selectedIdRef.current = selectedId;
  const lessonDirtyRef = useRef(false);
  const toastTimerRef = useRef<number | null>(null);
  const toastRef = useRef<HTMLDivElement | null>(null);
  const editorPanelRef = useRef<HTMLElement | null>(null);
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
      window.setTimeout(() => {
        toastRef.current?.scrollIntoView({ behavior: "smooth", block: "nearest" });
      }, 0);
    },
    [clearToastTimer]
  );

  useEffect(() => () => clearToastTimer(), [clearToastTimer]);

  const selected = useMemo(
    () => courses.find((course) => course.id === selectedId) ?? null,
    [courses, selectedId]
  );
  const visibleCourses = useMemo(() => {
    const q = courseSearch.trim().toLowerCase();
    return courses.filter((course) => {
      const archived = Boolean(course.archivedAt);
      const rev = course.reviewStatus ?? (course.isPublished ? "approved" : "draft");
      if (courseFilter === "active" && archived) return false;
      if (courseFilter === "archived" && !archived) return false;
      if (courseFilter === "in_review" && (archived || rev !== "in_review")) return false;
      if (courseFilter === "published" && (archived || !course.isPublished)) return false;
      if (courseFilter === "drafts" && (archived || course.isPublished)) return false;
      if (q) {
        const hay = `${course.title} ${course.slug} ${course.mentorName ?? ""}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [courses, courseFilter, courseSearch]);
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
          (storedId && list.find((c) => c.id === storedId && !c.archivedAt)?.id) ||
          list.find((c) => !c.archivedAt)?.id ||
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

  const currentDraftKey = useMemo(
    () => courseDraftKey(newCourse ? "new" : selectedId || "none"),
    [newCourse, selectedId]
  );

  // Sync course form when switching to another course and offer restoring any saved draft.
  useEffect(() => {
    if (!selected) return;
    const next = toCourseForm(selected);
    setCourseForm(next);
    setBaseCourseForm(next);
    setCourseErrors({});
    setReviewActionMode(null);
    setReviewNoteInput("");
    setCourseSlugTouched(false);
    setEditor(null);
    lessonDirtyRef.current = false;
    const draft = readCourseDraft<CourseFormState>(localStorage, courseDraftKey(selected.id));
    setRestorableDraft(draft && courseFormsDiffer(draft.form, next) ? draft : null);
  }, [selected?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  // Autosave unsaved course edits locally every 800ms.
  useEffect(() => {
    if (!courseDirty || (!selectedId && !newCourse)) return;
    const timer = window.setTimeout(() => {
      writeCourseDraft(localStorage, currentDraftKey, courseForm);
    }, 800);
    return () => window.clearTimeout(timer);
  }, [courseForm, courseDirty, currentDraftKey, selectedId, newCourse]);

  // Warn before closing or reloading tab while course form or syllabus has unsaved changes.
  useEffect(() => {
    if (!courseDirty) return;
    const warn = (event: BeforeUnloadEvent) => {
      event.preventDefault();
    };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [courseDirty]);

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

  async function switchMentorTab(tab: "courses" | "profile") {
    if (tab === mentorTab) return;
    if (mentorTab === "courses" && !(await confirmDiscardUnsaved())) return;
    setEditor(null);
    setMentorTab(tab);
  }

  async function startCreateCourse() {
    if (!(await confirmDiscardUnsaved())) return;
    setNewCourse(true);
    setSelectedId("");
    setEditor(null);
    setCourseErrors({});
    setCourseSlugTouched(false);
    setCourseForm(EMPTY_COURSE_FORM);
    setBaseCourseForm(EMPTY_COURSE_FORM);
    const newDraft = readCourseDraft<CourseFormState>(localStorage, courseDraftKey("new"));
    setRestorableDraft(newDraft && courseFormsDiffer(newDraft.form, EMPTY_COURSE_FORM) ? newDraft : null);
  }

  async function selectCourse(courseId: string) {
    if (courseId === selectedId && !newCourse && !editor) {
      if (typeof window !== "undefined" && window.innerWidth < 900) {
        editorPanelRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
      }
      return;
    }
    if (!(await confirmDiscardUnsaved())) return;
    setNewCourse(false);
    setEditor(null);
    setSelectedId(courseId);
    if (typeof window !== "undefined" && window.innerWidth < 900) {
      window.setTimeout(() => {
        editorPanelRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
      }, 50);
    }
  }

  function validateCourseForm(form: CourseFormState): Record<string, string> {
    const errors: Record<string, string> = {};
    const slug = form.slug.trim();
    if (!form.title.trim()) errors.title = "Give the course a title.";
    if (!slug) errors.slug = "Add a course address (slug).";
    else if (slug === "mine") errors.slug = "\"mine\" is reserved. Pick another address.";
    else if (!SLUG_PATTERN.test(slug)) errors.slug = "Use lowercase letters, numbers, and single hyphens only.";
    if (!form.tagline.trim()) errors.tagline = "Write a concise course tagline.";
    if (!form.description.trim()) errors.description = "Add a course description.";
    const playlist = normalizeOptionalUrl(form.playlistUrl);
    if (form.format !== "written" && playlist && !/^https?:\/\//i.test(playlist)) {
      errors.playlistUrl = "Playlist link must start with https:// or http://.";
    }
    if (form.language && !form.language.trim()) errors.language = "Specify a language name.";
    return errors;
  }

  async function saveCourse(): Promise<boolean> {
    const cleanedPlaylist = normalizeOptionalUrl(courseForm.playlistUrl);
    const candidateForm =
      cleanedPlaylist !== courseForm.playlistUrl ? { ...courseForm, playlistUrl: cleanedPlaylist } : courseForm;
    if (candidateForm !== courseForm) setCourseForm(candidateForm);

    const localErrors = validateCourseForm(candidateForm);
    if (Object.keys(localErrors).length > 0) {
      setCourseErrors(localErrors);
      flashError(Object.values(localErrors)[0]!);
      return false;
    }
    setCourseErrors({});

    if (!isAdmin && candidateForm.isPublished) {
      const hasPublishedLesson = !newCourse && Boolean(selected?.videos.some((v) => v.isPublished));
      if (!hasPublishedLesson) {
        flashError("Add and publish at least one lesson before publishing this course.");
        return false;
      }
      const reviewState = selected?.reviewStatus ?? (selected?.isPublished ? "approved" : "draft");
      if (selected?.lockedByAdmin) {
        flashError(selected.lockReason ? `Locked by admin: ${selected.lockReason}` : "Locked by moderator. Resubmit for review first.");
        return false;
      }
      if (reviewState !== "approved") {
        flashError("Submit this course for admin review before publishing it.");
        return false;
      }
    }

    const wasNew = newCourse;
    const url = wasNew ? endpoints.createCourse : endpoints.updateCourse(selectedId);
    const method = wasNew ? "POST" : "PATCH";

    let payload: Record<string, unknown>;
    if (wasNew) {
      payload = {
        slug: candidateForm.slug.trim(),
        title: candidateForm.title.trim(),
        tagline: candidateForm.tagline.trim(),
        description: candidateForm.description.trim(),
        playlistUrl: candidateForm.format === "written" ? null : candidateForm.playlistUrl.trim() || null,
        startDate: candidateForm.startDate || null,
        isPublished: isAdmin ? candidateForm.isPublished : false,
        format: candidateForm.format,
        ...(candidateForm.language.trim() ? { language: candidateForm.language.trim() } : { language: undefined }),
        syllabusMarkdown: candidateForm.syllabusMarkdown.trim() || null,
      };
      if (isAdmin) {
        payload.order = Number.isFinite(candidateForm.order) ? candidateForm.order : 0;
        payload.mentorId = candidateForm.mentorId || null;
      }
    } else {
      // Dirty-only PATCH avoids overwriting concurrent changes (or admin takedowns) on untouched fields.
      payload = {};
      if (candidateForm.slug !== baseCourseForm.slug) payload.slug = candidateForm.slug.trim();
      if (candidateForm.title !== baseCourseForm.title) payload.title = candidateForm.title.trim();
      if (candidateForm.tagline !== baseCourseForm.tagline) payload.tagline = candidateForm.tagline.trim();
      if (candidateForm.description !== baseCourseForm.description) payload.description = candidateForm.description.trim();
      if (candidateForm.format !== baseCourseForm.format) {
        payload.format = candidateForm.format;
        if (candidateForm.format === "written") payload.playlistUrl = null;
      }
      if (candidateForm.playlistUrl !== baseCourseForm.playlistUrl && candidateForm.format !== "written") {
        payload.playlistUrl = candidateForm.playlistUrl.trim() || null;
      }
      if (candidateForm.startDate !== baseCourseForm.startDate) payload.startDate = candidateForm.startDate || null;
      if (candidateForm.language !== baseCourseForm.language) {
        payload.language = candidateForm.language.trim() || undefined;
      }
      if (candidateForm.isPublished !== baseCourseForm.isPublished) payload.isPublished = candidateForm.isPublished;
      if (candidateForm.syllabusMarkdown !== baseCourseForm.syllabusMarkdown) {
        payload.syllabusMarkdown = candidateForm.syllabusMarkdown.trim() || null;
      }
      if (isAdmin && candidateForm.order !== baseCourseForm.order) {
        payload.order = Number.isFinite(candidateForm.order) ? candidateForm.order : 0;
      }
      if (isAdmin && candidateForm.mentorId !== baseCourseForm.mentorId) {
        payload.mentorId = candidateForm.mentorId || null;
      }
      if (Object.keys(payload).length === 0) {
        flashSuccess("All changes already saved.");
        return true;
      }
      if (selected?.updatedAt) {
        payload.expectedUpdatedAt = selected.updatedAt;
      }
    }

    setSaving(true);
    try {
      const data = await apiClient.request<{ course: StudioCourse }>(url, {
        method,
        body: JSON.stringify(payload),
      });
      clearCourseDraft(localStorage, currentDraftKey);
      setRestorableDraft(null);
      flashSuccess(wasNew ? "Draft course created." : "Course saved.");
      setNewCourse(false);
      const next = toCourseForm(data.course);
      setCourseForm(next);
      setBaseCourseForm(next);
      setCourseSlugTouched(false);
      await load(data.course.id);
      return true;
    } catch (error) {
      setCourseErrors(serverFieldErrors(error));
      flashError(studioMessage(error));
      return false;
    } finally {
      setSaving(false);
    }
  }

  async function submitCourseForReview() {
    if (!selected || busy) return;
    if (courseDirty) {
      const saved = await saveCourse();
      if (!saved) return;
    }
    setBusy(true);
    try {
      const res = await apiClient.request<{ course: StudioCourse }>(endpoints.submitReview(selected.id), {
        method: "POST",
        body: JSON.stringify({}),
      });
      const next = toCourseForm(res.course);
      setCourseForm(next);
      setBaseCourseForm(next);
      flashSuccess("Course submitted for admin review. You will be emailed once reviewed.");
      await load(res.course.id);
    } catch (error) {
      flashError(studioMessage(error));
    } finally {
      setBusy(false);
    }
  }

  async function moderateCourse(action: "approve" | "request_changes" | "lock" | "unlock", publish?: boolean) {
    if (!selected || !endpoints.reviewCourse || busy) return;
    const note = reviewNoteInput.trim() || null;
    if ((action === "request_changes" || action === "lock") && !note) {
      flashError("Add a brief moderator note explaining what needs attention.");
      return;
    }
    setBusy(true);
    try {
      const res = await apiClient.request<{ course: StudioCourse }>(endpoints.reviewCourse(selected.id), {
        method: "POST",
        body: JSON.stringify({ action, note, ...(publish !== undefined ? { publish } : {}) }),
      });
      setReviewActionMode(null);
      setReviewNoteInput("");
      const next = toCourseForm(res.course);
      setCourseForm(next);
      setBaseCourseForm(next);
      flashSuccess(
        action === "approve"
          ? publish
            ? "Course approved and published to the live catalog."
            : "Course approved for publishing."
          : action === "lock"
            ? "Course unpublished and locked. Mentor has been notified."
            : action === "unlock"
              ? "Course moderator lock cleared."
              : "Changes requested and mentor notified."
      );
      await load(res.course.id);
    } catch (error) {
      flashError(studioMessage(error));
    } finally {
      setBusy(false);
    }
  }

  async function restoreSelectedCourse() {
    if (!selected || busy) return;
    setBusy(true);
    try {
      const res = await apiClient.request<{ course: StudioCourse }>(endpoints.restoreCourse(selected.id), {
        method: "POST",
        body: JSON.stringify({}),
      });
      setCourseFilter("active");
      flashSuccess(`Restored "${res.course.title}" as unpublished.`);
      await load(res.course.id);
    } catch (error) {
      flashError(studioMessage(error));
    } finally {
      setBusy(false);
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
    const syllabusBefore = selected.syllabusMarkdown ?? "";
    if (courseForm.syllabusMarkdown !== syllabusBefore) {
      const ok = await confirmDialog({
        title: "Unsaved syllabus changes",
        message: "Reordering updates syllabus lesson links [vN] on the server. Continuing will refresh the syllabus from the server and overwrite your unsaved syllabus edits. Save the course first if you want to keep them.",
        confirmText: "Reorder & sync syllabus",
        danger: true,
      });
      if (!ok) return;
    }
    setBusy(true);
    try {
      const updated = await apiClient.request<StudioCourse>(endpoints.reorderLessons(movingCourseId), {
        method: "PUT",
        body: JSON.stringify({ lessonIds: next.map((item) => item.id) }),
      });
      setCourses((prev) => prev.map((c) => (c.id === movingCourseId ? updated : c)));
      if (selectedIdRef.current === movingCourseId) {
        const syllabusAfter = updated.syllabusMarkdown ?? "";
        setCourseForm((form) => ({ ...form, syllabusMarkdown: syllabusAfter }));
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
  const effectiveReview = selected ? (selected.reviewStatus ?? (selected.isPublished ? "approved" : "draft")) : "draft";
  const isArchived = Boolean(selected?.archivedAt);

  return (
    <main className="admin-page">
      <div className="admin-shell">
        <header className="admin-header">
          <div>
            <span className="eyebrow">{isAdmin ? "Un BookStep / Admin" : "Un BookStep / Mentor Studio"}</span>
            <h1>{isAdmin ? "Course studio." : "Your courses."}</h1>
            <p>
              {isAdmin
                ? "Manage courses, review mentor submissions, moderate locks, and control the catalog."
                : "Create draft courses, write lessons, preview as a student, and submit for admin review."}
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
          <div ref={toastRef} className={`admin-toast admin-toast-${messageType}`} role="alert">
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
                ["Active Courses", overview?.counts?.courses ?? 0],
                ["Published", overview?.counts?.publishedCourses ?? 0],
                ["Course Reviews", overview?.counts?.pendingReviewCourses ?? 0],
                ["Mentor Apps", overview?.counts?.pendingApplications ?? 0],
                ["Lessons", overview?.counts?.videos ?? 0],
                ["Learners", overview?.counts?.users ?? 0],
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
                {(overview?.counts?.pendingReviewCourses ?? 0) > 0 ? ` (${overview?.counts?.pendingReviewCourses})` : ""}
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
                Mentors &amp; Applications
                {(overview?.counts?.pendingApplications ?? 0) > 0 ? ` (${overview?.counts?.pendingApplications})` : ""}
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
        ) : (
          <div className="flex flex-wrap items-center gap-2 mt-4 mb-6 border-b border-[var(--line-soft)] pb-3">
            <button
              type="button"
              onClick={() => void switchMentorTab("courses")}
              className={`rounded-full px-5 py-2 text-sm font-semibold transition-all ${
                mentorTab === "courses"
                  ? "bg-[var(--ink)] text-[var(--bg)] shadow-xs"
                  : "text-muted hover:text-ink hover:bg-[var(--nav-hover)]"
              }`}
            >
              Courses ({courses.filter((c) => !c.archivedAt).length})
            </button>
            <button
              type="button"
              onClick={() => void switchMentorTab("profile")}
              className={`rounded-full px-5 py-2 text-sm font-semibold transition-all ${
                mentorTab === "profile"
                  ? "bg-[var(--ink)] text-[var(--bg)] shadow-xs"
                  : "text-muted hover:text-ink hover:bg-[var(--nav-hover)]"
              }`}
            >
              My Public Profile
            </button>
          </div>
        )}

        {isAdmin && adminTab === "mentors" ? (
          <MentorApplicationsManager />
        ) : isAdmin && adminTab === "reviews" ? (
          <ReviewsModeration />
        ) : !isAdmin && mentorTab === "profile" ? (
          <MentorProfileEditor />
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
              <div className="mb-2 space-y-2">
                <div className="relative">
                  <Search size={13} className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-muted" />
                  <input
                    type="search"
                    value={courseSearch}
                    onChange={(e) => setCourseSearch(e.target.value)}
                    placeholder="Filter courses or mentors…"
                    className="field pl-8 text-xs py-1.5"
                    aria-label="Filter courses"
                  />
                </div>
                <div className="flex flex-wrap gap-1">
                  {([
                    ["active", "Active"],
                    ["in_review", "Review"],
                    ["published", "Live"],
                    ["drafts", "Drafts"],
                    ["archived", "Archived"],
                  ] as const).map(([key, label]) => (
                    <button
                      key={key}
                      type="button"
                      onClick={() => setCourseFilter(key)}
                      className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold transition ${
                        courseFilter === key
                          ? "bg-[var(--ink)] text-[var(--bg)]"
                          : "bg-ink/5 text-muted hover:text-ink"
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </div>
              {loading ? (
                <div className="admin-muted">Loading…</div>
              ) : visibleCourses.length === 0 ? (
                <div className="admin-muted" style={{ padding: "12px 6px" }}>
                  {courses.length === 0 ? "No courses yet. Click + to create one." : "No courses match this filter."}
                </div>
              ) : (
                visibleCourses.map((course) => {
                  const rev = course.reviewStatus ?? (course.isPublished ? "approved" : "draft");
                  const statusChip = course.archivedAt
                    ? "Archived"
                    : course.lockedByAdmin
                      ? "Locked"
                      : course.isPublished
                        ? "Live"
                        : REVIEW_STATUS_LABEL[rev];
                  return (
                    <div key={course.id} className="relative flex items-center">
                      <button
                        type="button"
                        className={`admin-course-item flex-1${selectedId === course.id && !newCourse ? " active" : ""}`}
                        onClick={() => void selectCourse(course.id)}
                      >
                        <span className="admin-course-monogram">
                          {Array.from(course.title).slice(0, 2).join("").toUpperCase()}
                        </span>
                        <span className="min-w-0 flex-1">
                          <strong className="truncate block">{course.title}</strong>
                          <small className="block truncate">
                            {course.mentorName ? `${course.mentorName} · ` : ""}
                            {FORMAT_LABEL[(course.format ?? "both") as CourseFormat]} · {course.videoCount}{" "}
                            {course.videoCount === 1 ? "lesson" : "lessons"} · {statusChip}
                          </small>
                          {course.updatedAt ? (
                            <small className="block opacity-75">Updated {new Date(course.updatedAt).toLocaleDateString()}</small>
                          ) : null}
                        </span>
                      </button>
                      {course.isPublished && !course.archivedAt ? (
                        <Link
                          href={`/courses/${course.slug}`}
                          target="_blank"
                          title="Open public course page"
                          aria-label={`Open ${course.title} public page`}
                          className="ml-1 shrink-0 rounded-lg p-1.5 text-muted hover:text-ink"
                        >
                          <ExternalLink size={13} />
                        </Link>
                      ) : null}
                    </div>
                  );
                })
              )}
            </aside>

            <section className="admin-editor" ref={editorPanelRef}>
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
                      <span className="eyebrow">
                        {newCourse
                          ? "New course"
                          : isArchived
                            ? "Archived course"
                            : `Course · ${REVIEW_STATUS_LABEL[effectiveReview]}${selected?.lockedByAdmin ? " · Locked" : ""}`}
                      </span>
                      <h2>{newCourse ? "Create a course" : selected?.title ?? "Select or create a course"}</h2>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      {!newCourse && selected ? (
                        <button type="button" className="button button-ghost button-xs" onClick={() => setPreviewOpen(true)}>
                          <Eye size={14} /> Preview
                        </button>
                      ) : null}
                      {!newCourse && selected && selected.isPublished && !isArchived ? (
                        <Link href={`/courses/${selected.slug}`} target="_blank" className="button button-ghost button-xs">
                          Live page <ExternalLink size={13} />
                        </Link>
                      ) : null}
                      {!newCourse && selected ? (
                        isArchived ? (
                          <button type="button" className="button button-primary button-xs" onClick={restoreSelectedCourse} disabled={busy}>
                            <RotateCcw size={14} /> Restore course
                          </button>
                        ) : (
                          <button type="button" className="admin-danger" onClick={archiveCourse} disabled={busy}>
                            <Archive size={14} /> Archive course
                          </button>
                        )
                      ) : null}
                    </div>
                  </div>

                  {restorableDraft ? (
                    <div className="mb-4 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[var(--line)] bg-[var(--surface)] px-4 py-2.5 text-xs">
                      <span>Found unsaved course edits from {ago(restorableDraft.savedAt)}.</span>
                      <div className="flex items-center gap-3">
                        <button
                          type="button"
                          className="studio-link font-semibold"
                          onClick={() => {
                            setCourseForm(restorableDraft.form);
                            setRestorableDraft(null);
                          }}
                        >
                          Restore edits
                        </button>
                        <button
                          type="button"
                          className="studio-link text-danger"
                          onClick={() => {
                            clearCourseDraft(localStorage, currentDraftKey);
                            setRestorableDraft(null);
                          }}
                        >
                          Discard
                        </button>
                      </div>
                    </div>
                  ) : null}

                  {!newCourse && selected && (selected.lockedByAdmin || effectiveReview === "changes_requested" || effectiveReview === "in_review") ? (
                    <div
                      className={`mb-5 rounded-2xl border p-4 text-sm ${
                        selected.lockedByAdmin || effectiveReview === "changes_requested"
                          ? "border-danger/30 bg-danger/10 text-danger"
                          : "border-[var(--line)] bg-[var(--surface)] text-ink"
                      }`}
                    >
                      <strong className="block">
                        {selected.lockedByAdmin
                          ? "Unpublished and locked by moderator"
                          : effectiveReview === "changes_requested"
                            ? "Moderator requested changes"
                            : "Submitted for review"}
                      </strong>
                      <p className="mt-1 text-xs leading-relaxed">
                        {selected.lockedByAdmin
                          ? selected.lockReason || "Update the course and resubmit for review before publishing."
                          : effectiveReview === "changes_requested"
                            ? selected.reviewNote || "Address the moderator feedback below, save, and resubmit."
                            : "An administrator is reviewing this course before it can go live to learners."}
                      </p>
                    </div>
                  ) : null}

                  {isAdmin && !newCourse && selected && !isArchived ? (
                    <div className="mb-5 rounded-2xl border border-[var(--line)] bg-[var(--surface)] p-4 space-y-3">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="text-xs font-semibold text-muted">
                          Review &amp; Moderation ({REVIEW_STATUS_LABEL[effectiveReview]})
                          {selected.mentorName ? ` · Mentor: ${selected.mentorName}` : ""}
                        </span>
                        <div className="flex flex-wrap items-center gap-2">
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => void moderateCourse("approve", false)}
                            className="button button-ghost button-xs"
                          >
                            Approve
                          </button>
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => void moderateCourse("approve", true)}
                            className="button button-primary button-xs"
                          >
                            Approve &amp; Publish
                          </button>
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => setReviewActionMode(reviewActionMode === "request_changes" ? null : "request_changes")}
                            className="button button-ghost button-xs"
                          >
                            Request changes
                          </button>
                          {selected.lockedByAdmin ? (
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => void moderateCourse("unlock")}
                              className="button button-ghost button-xs"
                            >
                              <Unlock size={13} /> Unlock
                            </button>
                          ) : (
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => setReviewActionMode(reviewActionMode === "lock" ? null : "lock")}
                              className="button button-quiet button-xs button-danger-quiet"
                            >
                              <Lock size={13} /> Lock &amp; unpublish
                            </button>
                          )}
                        </div>
                      </div>
                      {reviewActionMode ? (
                        <div className="space-y-2 border-t border-[var(--line-soft)] pt-3">
                          <textarea
                            rows={2}
                            value={reviewNoteInput}
                            onChange={(e) => setReviewNoteInput(e.target.value)}
                            placeholder={
                              reviewActionMode === "lock"
                                ? "Reason for locking / taking down this course (emailed to mentor)..."
                                : "Note explaining what the mentor should update..."
                            }
                            className="field text-xs"
                          />
                          <div className="flex justify-end gap-2">
                            <button
                              type="button"
                              className="button button-ghost button-xs"
                              onClick={() => {
                                setReviewActionMode(null);
                                setReviewNoteInput("");
                              }}
                            >
                              Cancel
                            </button>
                            <button
                              type="button"
                              disabled={busy}
                              className="button button-primary button-xs"
                              onClick={() => void moderateCourse(reviewActionMode)}
                            >
                              {reviewActionMode === "lock" ? "Confirm Lock" : "Send Review Note"}
                            </button>
                          </div>
                        </div>
                      ) : null}
                    </div>
                  ) : null}

                  {selected || newCourse ? (
                    <>
                      <div className="admin-form-grid">
                        <label>
                          Title
                          <input
                            value={courseForm.title}
                            onChange={(e) => {
                              const title = e.target.value;
                              setCourseErrors((prev) => ({ ...prev, title: "" }));
                              setCourseForm((prev) => ({
                                ...prev,
                                title,
                                ...(newCourse && !courseSlugTouched ? { slug: slugifyTitle(title) } : {}),
                              }));
                            }}
                            placeholder="MERN Stack"
                            aria-invalid={Boolean(courseErrors.title) || undefined}
                          />
                          {courseErrors.title ? <small className="studio-error block">{courseErrors.title}</small> : null}
                        </label>
                        <label>
                          Address (slug)
                          <input
                            value={courseForm.slug}
                            onChange={(e) => {
                              setCourseSlugTouched(true);
                              setCourseErrors((prev) => ({ ...prev, slug: "" }));
                              setCourseForm((prev) => ({ ...prev, slug: cleanTypedSlug(e.target.value) }));
                            }}
                            placeholder="mern-stack"
                            aria-invalid={Boolean(courseErrors.slug) || undefined}
                          />
                          {courseErrors.slug ? (
                            <small className="studio-error block">{courseErrors.slug}</small>
                          ) : !newCourse ? (
                            <small className="studio-hint">Published course addresses redirect automatically if renamed.</small>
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
                            onChange={(e) => {
                              setCourseErrors((prev) => ({ ...prev, tagline: "" }));
                              setCourseForm((prev) => ({ ...prev, tagline: e.target.value }));
                            }}
                            aria-invalid={Boolean(courseErrors.tagline) || undefined}
                          />
                          {courseErrors.tagline ? <small className="studio-error block">{courseErrors.tagline}</small> : null}
                        </label>
                        <label>
                          Description
                          <textarea
                            rows={5}
                            value={courseForm.description}
                            onChange={(e) => {
                              setCourseErrors((prev) => ({ ...prev, description: "" }));
                              setCourseForm((prev) => ({ ...prev, description: e.target.value }));
                            }}
                            aria-invalid={Boolean(courseErrors.description) || undefined}
                          />
                          {courseErrors.description ? <small className="studio-error block">{courseErrors.description}</small> : null}
                        </label>
                        {courseForm.format !== "written" ? (
                          <label>
                            Playlist URL
                            <input
                              value={courseForm.playlistUrl}
                              onChange={(e) => {
                                setCourseErrors((prev) => ({ ...prev, playlistUrl: "" }));
                                setCourseForm((prev) => ({ ...prev, playlistUrl: e.target.value }));
                              }}
                              onBlur={() =>
                                setCourseForm((prev) => ({ ...prev, playlistUrl: normalizeOptionalUrl(prev.playlistUrl) }))
                              }
                              placeholder="https://www.youtube.com/playlist?..."
                              aria-invalid={Boolean(courseErrors.playlistUrl) || undefined}
                            />
                            {courseErrors.playlistUrl ? <small className="studio-error block">{courseErrors.playlistUrl}</small> : null}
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
                            disabled={
                              isArchived ||
                              (!isAdmin &&
                                (newCourse ||
                                  publishedLessonCount === 0 ||
                                  Boolean(selected?.lockedByAdmin) ||
                                  effectiveReview !== "approved"))
                            }
                          />
                          {!isAdmin && !isArchived && (newCourse || publishedLessonCount === 0 || selected?.lockedByAdmin || effectiveReview !== "approved") ? (
                            <small className="studio-hint">
                              {newCourse
                                ? "Save this draft course and publish at least 1 lesson first."
                                : publishedLessonCount === 0
                                  ? "Publish at least 1 lesson before submitting or going live."
                                  : selected?.lockedByAdmin
                                    ? "Course is locked by moderator. Fix issues and submit for review."
                                    : effectiveReview === "in_review"
                                      ? "Submitted and waiting for admin approval."
                                      : "Submit for admin review once at least 1 lesson is ready."}
                            </small>
                          ) : null}
                        </label>
                      </div>

                      <div className="flex flex-wrap items-center gap-3">
                        <button type="button" className="admin-primary" onClick={() => void saveCourse()} disabled={saving || isArchived}>
                          <Save size={15} /> {saving ? "Saving…" : newCourse ? "Create draft course" : "Save course"}
                        </button>
                        {!isAdmin && !newCourse && selected && !isArchived && effectiveReview !== "approved" && effectiveReview !== "in_review" ? (
                          <button
                            type="button"
                            className="button button-ghost button-sm"
                            onClick={() => void submitCourseForReview()}
                            disabled={busy || saving || publishedLessonCount === 0}
                          >
                            <Send size={14} /> Submit for admin review
                          </button>
                        ) : null}
                      </div>

                      {!newCourse && selected ? (
                        <CourseReadiness
                          key={selected.id}
                          reviewStatus={effectiveReview}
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
                          busy={busy || isArchived}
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
                          saving={saving || isArchived}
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
                <h3>Recent activity</h3>
              </div>
              <span className="admin-audit-note">Course, lesson, review, and moderation actions are logged.</span>
            </div>
            <div className="admin-audit-list">
              {overview?.activity?.length ? (
                overview.activity.map((event) => (
                  <div className="admin-audit-row" key={event.id}>
                    <span className={`admin-audit-action ${auditActionTone(event.action)}`} title={event.action}>
                      {event.actorRole ? `[${event.actorRole}] ` : ""}
                      {event.action}
                    </span>
                    <strong>
                      {event.summary}
                      {event.actorEmail ? ` — ${event.actorEmail}` : ""}
                    </strong>
                    <time dateTime={event.createdAt}>{parseApiDate(event.createdAt).toLocaleString()}</time>
                  </div>
                ))
              ) : (
                <div className="admin-empty">No activity logged yet.</div>
              )}
            </div>
          </section>
        ) : null}
      </div>

      <CoursePreviewModal
        open={previewOpen}
        onClose={() => setPreviewOpen(false)}
        title={courseForm.title}
        tagline={courseForm.tagline}
        description={courseForm.description}
        format={courseForm.format}
        language={courseForm.language}
        syllabusMarkdown={courseForm.syllabusMarkdown}
        lessons={selected?.videos ?? []}
        fetchLessonNotes={
          selected
            ? async (lessonId) => {
                const { lesson } = await apiClient.request<{ lesson: StudioLesson }>(
                  endpoints.getLesson(selected.id, lessonId)
                );
                return lesson.notesMarkdown ?? null;
              }
            : undefined
        }
      />

      {isAdmin && !(editor && selected) ? <AiFloatingButton adminEmail={userEmail} /> : null}
    </main>
  );
}
