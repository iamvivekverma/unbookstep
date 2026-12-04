"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import apiClient from "@/api/client";
import { signIn } from "@/features/auth/AuthProvider";
import CourseHero from "@/components/CourseHero";
import { rememberLastLesson } from "@/components/ContinueLearning";
import { formatPostDates, MentorProfileCard, type AttributionMentor } from "@/components/MentorAttribution";
import StudyAssistant from "@/components/student/StudyAssistant";
import MyNotes from "@/components/student/MyNotes";
import type { TocEntry } from "@/lib/reader/headings";
import { neighbours, positionLabel, type OutlineLesson } from "@/lib/reader/outline";
import { lessonHref } from "@/lib/reader/urls";
import LessonPager, { type PagerLesson } from "./LessonPager";
import OnThisPage from "./OnThisPage";
import OutlineSidebar from "./OutlineSidebar";
import ReadingProgress from "./ReadingProgress";
import { useActiveHeading } from "./useActiveHeading";
import { useLessonCompletion } from "./useLessonCompletion";
import { IconArrowLeft, IconArrowRight, IconCheck, IconChevron, IconList, IconX } from "./icons";

type Props = {
  course: {
    id: string;
    slug: string;
    title: string;
    tagline?: string | null;
    description?: string | null;
    language?: string | null;
    startDate?: string | null;
    createdAt?: string | null;
    updatedAt?: string | null;
    readingMinutes?: number;
  };
  lessons: OutlineLesson[];
  lesson: {
    id: string;
    slug: string;
    order: number;
    title: string;
    section: string | null;
    createdAt?: string | null;
    updatedAt?: string | null;
  };
  previous: PagerLesson | null;
  next: PagerLesson | null;
  toc: TocEntry[];
  mentor?: AttributionMentor | null;
  dateSummary?: string | null;
  /** The lesson's heading block: breadcrumb, title, summary, author. Drawn on the server. */
  header: ReactNode;
  /** The lesson text. Drawn on the server. */
  children: ReactNode;
};

/**
 * The page a student reads a written lesson on.
 *
 *   wide:    contents of the course | the lesson | headings of this lesson
 *   medium:  contents of the course | the lesson
 *   narrow:  a bar with a Contents button (the contents open as a drawer) above the lesson
 *
 * The lesson itself arrives already drawn (so it is fast and readable by search engines); this component adds
 * everything that depends on who is reading: their progress, their notes, the study assistant.
 */
export default function TutorialReader({ course, lessons, lesson, previous, next, toc, mentor, dateSummary, header, children }: Props) {
  const router = useRouter();

  const [drawerOpen, setDrawerOpen] = useState(false);
  const [notesOpen, setNotesOpen] = useState(false);
  const [toast, setToast] = useState<{ message: string; signIn?: boolean } | null>(null);
  const [busy, setBusy] = useState(false);
  const [savingId, setSavingId] = useState<string | null>(null);
  const toastTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  const showToast = useCallback((message: string, withSignIn = false) => {
    setToast({ message, signIn: withSignIn });
    clearTimeout(toastTimer.current);
    toastTimer.current = setTimeout(() => setToast(null), 6000);
  }, []);
  useEffect(() => () => clearTimeout(toastTimer.current), []);

  /* Progress: loaded once per visit, kept while moving between lessons of the same course. */
  const { completed, setCompleted, state: progress, status } = useLessonCompletion(course.id, () =>
    showToast("We could not load your progress. Reload the page to try again.")
  );

  const hasToc = toc.length >= 2;
  const { index, previous: prevInOrder, next: nextInOrder } = useMemo(() => neighbours(lessons, lesson.id), [lessons, lesson.id]);
  const activeHeading = useActiveHeading(toc.map((entry) => entry.id));
  const signedIn = status === "authenticated";
  const done = Boolean(completed[lesson.id]);

  /* "Continue where you left off" on the home page, for this device. */
  useEffect(() => {
    rememberLastLesson({ slug: course.slug, courseTitle: course.title, videoTitle: lesson.title, order: lesson.order, href: lessonHref(course.slug, lesson.slug) });
  }, [course.slug, course.title, lesson.slug, lesson.title, lesson.order]);

  /* The contents drawer follows the lesson: choosing a lesson closes it. */
  useEffect(() => setDrawerOpen(false), [lesson.id]);

  const openSignIn = useCallback(() => {
    signIn(undefined, { callbackUrl: lessonHref(course.slug, lesson.slug) });
  }, [course.slug, lesson.slug]);

  /** Marks the lesson done or not done. Returns whether it worked. */
  async function setDone(value: boolean): Promise<boolean> {
    if (!signedIn) {
      showToast("Sign in to save your progress.", true);
      return false;
    }
    const before = completed;
    setCompleted({ ...completed, [lesson.id]: value });
    try {
      await apiClient.request(`/learning/lessons/${encodeURIComponent(lesson.id)}/progress`, { method: "PUT", body: JSON.stringify({ isCompleted: value }) });
      return true;
    } catch {
      setCompleted(before);
      showToast("We could not save that. Check your connection and try again.");
      return false;
    }
  }

  /** Toggles completion for any lesson directly from the sidebar, matching video courses. */
  async function toggleLessonDone(targetId: string) {
    if (status === "loading" || savingId) return;
    if (!signedIn) {
      showToast("Sign in to track progress.", true);
      return;
    }
    const nextValue = !completed[targetId];
    setSavingId(targetId);
    setCompleted((prev) => ({ ...prev, [targetId]: nextValue }));
    try {
      await apiClient.request(`/learning/lessons/${encodeURIComponent(targetId)}/progress`, {
        method: "PUT",
        body: JSON.stringify({ isCompleted: nextValue }),
      });
    } catch {
      setCompleted((prev) => ({ ...prev, [targetId]: !nextValue }));
      showToast("We could not save that. Check your connection and try again.");
    } finally {
      setSavingId(null);
    }
  }

  async function completeAndContinue() {
    if (busy) return;
    setBusy(true);
    const ok = done ? true : await setDone(true);
    setBusy(false);
    if (ok && nextInOrder) router.push(lessonHref(course.slug, nextInOrder.slug));
  }

  const openByOrder = useCallback(
    (order: number) => {
      const target = lessons.find((item) => item.order === order);
      if (target) router.push(lessonHref(course.slug, target.slug));
    },
    [lessons, course.slug, router]
  );

  /* The drawer: Escape closes it, Tab stays inside it, the page behind does not scroll, focus goes back to the button. */
  const drawerRef = useRef<HTMLDivElement>(null);
  const openerRef = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!drawerOpen) return;
    const opener = openerRef.current;
    const drawer = drawerRef.current;
    const previousOverflow = document.documentElement.style.overflow;
    document.documentElement.style.overflow = "hidden";
    drawer?.querySelector<HTMLElement>("[data-drawer-close]")?.focus();
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        setDrawerOpen(false);
        return;
      }
      if (event.key !== "Tab" || !drawer) return;
      const focusable = Array.from(drawer.querySelectorAll<HTMLElement>('a[href], button:not([disabled]), input:not([disabled]), [tabindex]:not([tabindex="-1"])')).filter((el) => !el.hasAttribute("hidden") && el.offsetParent !== null);
      if (!focusable.length) return;
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    };
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("keydown", onKey);
      document.documentElement.style.overflow = previousOverflow;
      opener?.focus();
    };
  }, [drawerOpen]);

  const sidebar = (onNavigate?: () => void) => (
    <OutlineSidebar
      course={course}
      lessons={lessons}
      currentId={lesson.id}
      completed={completed}
      progress={progress}
      savingId={savingId}
      onToggleDone={toggleLessonDone}
      onSignIn={openSignIn}
      onNavigate={onNavigate}
      variant={onNavigate ? "drawer" : "rail"}
    />
  );

  
  const courseDates = formatPostDates({
    createdAt: course.createdAt,
    updatedAt: course.updatedAt,
    startDate: course.startDate,
  });

  return (
    <>
    <div className="cv-bleed">
    <div className="cv-scope">
    <div className="reader">
      <ReadingProgress />

      <CourseHero
        className="reader-course-hero"
        title={course.title}
        titleAs="p"
        titleClassName="reader-course-title"
        tagline={course.tagline}
        description={course.description}
        format="written"
        language={course.language}
        dates={[
          ...(courseDates.published ? [`Published ${courseDates.published}`] : []),
          ...(courseDates.updated ? [`Updated ${courseDates.updated}`] : []),
        ]}
        mentor={mentor}
      />

      <div className="reader-layout">
        {/* Narrow screens: a bar instead of the sidebar. */}
        <div className="reader-bar">
          <button type="button" className="reader-bar-open" onClick={() => setDrawerOpen(true)} aria-haspopup="dialog" aria-expanded={drawerOpen} ref={openerRef}>
            <IconList size={17} />
            Contents
          </button>
          <span className="reader-bar-position">{positionLabel(index, lessons.length)}</span>
          {prevInOrder ? (
            <Link className="reader-bar-step" href={lessonHref(course.slug, prevInOrder.slug)} aria-label={`Previous lesson: ${prevInOrder.title}`}>
              <IconArrowLeft size={18} />
            </Link>
          ) : (
            <span className="reader-bar-step" aria-disabled="true">
              <IconArrowLeft size={18} />
            </span>
          )}
          {nextInOrder ? (
            <Link className="reader-bar-step" href={lessonHref(course.slug, nextInOrder.slug)} aria-label={`Next lesson: ${nextInOrder.title}`}>
              <IconArrowRight size={18} />
            </Link>
          ) : (
            <span className="reader-bar-step" aria-disabled="true">
              <IconArrowRight size={18} />
            </span>
          )}
        </div>

        <div className="reader-grid" data-has-toc={hasToc ? "true" : "false"}>
          <aside className="reader-side-col" id="reader-sidebar">
            {sidebar()}
          </aside>

          <div className="reader-main">
            {header}
            <OnThisPage toc={toc} activeId={activeHeading} variant="inline" />
            <article className="reader-article" data-reader-article>
              {children}
            </article>

            <section className="reader-end" aria-label="Finish this lesson">
              {nextInOrder ? (
                <button type="button" className="button button-primary" onClick={signedIn ? completeAndContinue : () => router.push(lessonHref(course.slug, nextInOrder.slug))} disabled={busy}>
                  {done || !signedIn ? "Next lesson" : "Mark complete & continue"}
                  <IconArrowRight size={16} />
                </button>
              ) : !done ? (
                <button type="button" className="button button-primary" onClick={() => setDone(true)} disabled={busy}>
                  <IconCheck size={16} />
                  Mark lesson complete
                </button>
              ) : (
                <Link className="button button-primary" href="/courses">
                  Browse more courses
                </Link>
              )}
              {done ? (
                <>
                  <span className="reader-end-text">{nextInOrder ? "Completed" : "You have completed every lesson."}</span>
                  <button type="button" className="reader-link" onClick={() => setDone(false)} disabled={busy}>
                    Undo
                  </button>
                </>
              ) : !signedIn && progress === "signed-out" ? (
                <button type="button" className="reader-link" onClick={openSignIn}>
                  Sign in to track your progress
                </button>
              ) : null}
            </section>

            {mentor ? (
              <MentorProfileCard
                mentor={mentor}
                roleLabel="Written by"
                dateSummary={dateSummary}
                className="reader-author-card"
              />
            ) : null}

            <LessonPager courseSlug={course.slug} previous={previous} next={next} />

            <details className="reader-notes" onToggle={(event) => setNotesOpen((event.currentTarget as HTMLDetailsElement).open)}>
              <summary>
                My notes for this lesson
                <IconChevron size={16} />
              </summary>
              {notesOpen ? (
                <div className="reader-notes-body">
                  <MyNotes videoId={lesson.id} signedIn={signedIn} loadingSession={status === "loading"} onSignIn={openSignIn} />
                </div>
              ) : null}
            </details>

          </div>

          {hasToc ? (
            <aside className="reader-toc-col">
              <OnThisPage toc={toc} activeId={activeHeading} variant="aside" />
            </aside>
          ) : null}
        </div>
      </div>

      {drawerOpen ? (
        <>
          <div className="reader-drawer-backdrop" onClick={() => setDrawerOpen(false)} aria-hidden="true" />
          <div className="reader-drawer" role="dialog" aria-modal="true" aria-label="Course contents" ref={drawerRef}>
            <div className="reader-drawer-head">
              <strong>Course contents</strong>
              <button type="button" className="reader-drawer-close" onClick={() => setDrawerOpen(false)} aria-label="Close contents" data-drawer-close>
                <IconX size={18} />
              </button>
            </div>
            <div className="reader-drawer-body">{sidebar(() => setDrawerOpen(false))}</div>
          </div>
        </>
      ) : null}

      {toast ? (
        <div className="reader-toast" role="status">
          <span>{toast.message}</span>
          {toast.signIn ? (
            <button type="button" className="button button-primary button-sm" onClick={openSignIn}>
              Sign in
            </button>
          ) : null}
          <button type="button" className="reader-drawer-close" style={{ width: 32, height: 32 }} onClick={() => setToast(null)} aria-label="Dismiss">
            <IconX size={15} />
          </button>
        </div>
      ) : null}
    </div>
    </div>
    </div>

      <StudyAssistant courseTitle={course.title} active={{ id: lesson.id, order: lesson.order, title: lesson.title }} onOpenLesson={openByOrder} />
    </>
  );
}
