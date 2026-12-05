"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useSession, signIn } from "@/features/auth/AuthProvider";
import { ArrowLeft, ArrowRight, Check, ChevronLeft, Circle, ExternalLink, ListChecks, NotebookPen, Play, X } from "lucide-react";
import { rememberLastLesson } from "./ContinueLearning";
import SyllabusView from "./SyllabusView";
import StudyAssistant from "./student/StudyAssistant";
import MyNotes from "./student/MyNotes";
import { parseSyllabus } from "@/lib/syllabus";
import { pickNextLesson } from "@/lib/lesson-navigation";
import type { MentorSummary } from "@/api/server";
import CourseHero from "./CourseHero";
import { MentorProfileCard } from "./MentorAttribution";
import { DockIcon } from "./reader/SidebarToggle";
import apiClient from "@/api/client";
import YouTubeEmbed from "./YouTubeEmbed";
import Markdown from "@/components/markdown/Markdown";

type Video = {
  id: string;
  /** Only video lessons have one. A written lesson inside a mixed course has none and shows its text instead. */
  youtubeId: string | null;
  title: string;
  description: string | null;
  order: number;
  durationSecs: number | null;
  notesMarkdown?: string | null;
};

type CourseViewerProps = {
  course: {
    id: string;
    slug: string;
    title: string;
    tagline: string;
    description: string;
    playlistUrl: string | null;
    startDate: string | null;
    language: string | null;
    format?: "video" | "written" | "both" | null;
    syllabusMarkdown?: string | null;
    mentor?: MentorSummary | null;
    videos: Video[];
  };
  initialProgress: Record<string, boolean>;
  initialNotes: string | null;
  initialSyllabusDone?: Record<string, boolean>;
  initialView?: "learn" | "syllabus";
  /** The lesson to open first, chosen on the server. */
  initialLessonId?: string;
  /** True when the link named a lesson (?lesson=4). Then this device's memory must not override it. */
  lessonLocked?: boolean;
};

function formatDuration(secs: number | null) {
  if (!secs) return null;
  const h = Math.floor(secs / 3600);
  const m = Math.floor((secs % 3600) / 60);
  const s = secs % 60;
  if (h) return `${h}h ${m}m`;
  return `${m}:${s.toString().padStart(2, "0")}`;
}

function formatStart(value: string | null): string | null {
  if (!value) return null;
  const day = /^(\d{4})-(\d{2})-(\d{2})/.exec(value);
  const date = day ? new Date(Number(day[1]), Number(day[2]) - 1, Number(day[3])) : new Date(value);
  if (Number.isNaN(date.getTime())) return null;
  const months = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  const text = `${String(date.getDate()).padStart(2, "0")} ${months[date.getMonth()]} ${date.getFullYear()}`;
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  return `${date > today ? "Starts" : "Started"} ${text}`;
}

const RAIL_KEY = "unbookstep:course-rail";

export default function CourseViewer({
  course,
  initialProgress,
  initialNotes,
  initialSyllabusDone = {},
  initialView = "learn",
  initialLessonId,
  lessonLocked = false,
}: CourseViewerProps) {
  const { data: session, status } = useSession();
  const isWrittenCourse = course.format === "written" || course.videos.every((v) => !v.youtubeId || v.youtubeId === "written");
  const [activeVideoId, setActiveVideoId] = useState(
    initialLessonId && course.videos.some((v) => v.id === initialLessonId) ? initialLessonId : course.videos[0]?.id ?? ""
  );
  const [tab, setTab] = useState<"video" | "notes" | "mine">(() => {
    const first = course.videos.find((v) => v.id === initialLessonId) ?? course.videos[0];
    return isWrittenCourse || !first?.youtubeId ? "notes" : "video";
  });
  const [progress, setProgress] = useState<Record<string, boolean>>(initialProgress);
  const [notes, setNotes] = useState<string | null>(initialNotes);
  const [notesLoading, setNotesLoading] = useState(false);
  const [notesError, setNotesError] = useState(false);
  const [savingId, setSavingId] = useState<string | null>(null);
  const [signInPrompt, setSignInPrompt] = useState(false);
  const syllabus = useMemo(() => parseSyllabus(course.syllabusMarkdown), [course.syllabusMarkdown]);
  const hasSyllabus = syllabus.modules.length > 0;
  const mentor = course.mentor;
  const [view, setView] = useState<"learn" | "syllabus">(initialView === "syllabus" && hasSyllabus ? "syllabus" : "learn");
  const [syllabusDone, setSyllabusDone] = useState<Record<string, boolean>>(initialSyllabusDone);
  const [collapsed, setCollapsed] = useState(false);
  const [railReady, setRailReady] = useState(false);

  useEffect(() => {
    try {
      setCollapsed(localStorage.getItem(RAIL_KEY) === "collapsed");
    } catch {}
    const frame = window.requestAnimationFrame(() => window.requestAnimationFrame(() => setRailReady(true)));
    return () => window.cancelAnimationFrame(frame);
  }, []);

  const toggleRail = useCallback(() => {
    setCollapsed((current) => {
      const next = !current;
      try {
        localStorage.setItem(RAIL_KEY, next ? "collapsed" : "open");
      } catch {}
      return next;
    });
  }, []);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== "[" || event.metaKey || event.ctrlKey || event.altKey) return;
      const target = event.target as HTMLElement | null;
      if (target?.closest("input, textarea, select, [contenteditable='true']")) return;
      event.preventDefault();
      toggleRail();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [toggleRail]);

  const latestSelectedVideoId = useRef(activeVideoId);
  const activeVideo = course.videos.find((v) => v.id === activeVideoId) ?? course.videos[0];
  const activeIndex = Math.max(0, course.videos.findIndex((v) => v.id === activeVideo?.id));
  const completedCount = course.videos.filter((v) => progress[v.id]).length;
  const pct = course.videos.length ? Math.round((completedCount / course.videos.length) * 100) : 0;
  const nextVideo = course.videos[activeIndex + 1];
  const previousVideo = course.videos[activeIndex - 1];
  // A written lesson (in a course that mixes videos and text) has no video to play: it opens on its text.
  const hasVideo = Boolean(activeVideo?.youtubeId);
  const shownTab = tab === "video" && !hasVideo ? "notes" : tab;

  useEffect(() => {
    if (!activeVideo) return;
    rememberLastLesson({ slug: course.slug, courseTitle: course.title, videoTitle: activeVideo.title, order: activeVideo.order });
  }, [activeVideo, course.slug, course.title]);

  // Signed-out local restore: return to last viewed lesson
  useEffect(() => {
    if (lessonLocked) return;
    if (status === "authenticated") return; // signed-in resumes from account progress
    let cancelled = false;
    try {
      const raw = localStorage.getItem(`unbookstep:course:${course.slug}:video`);
      if (!raw || raw === activeVideoId || initialProgress[raw] || !course.videos.some((video) => video.id === raw)) return;
      setActiveVideoId(raw);
      setTab(course.videos.find((video) => video.id === raw)?.youtubeId ? "video" : "notes");
      latestSelectedVideoId.current = raw;
      setNotesLoading(true);
      setNotesError(false);
      apiClient
        .request<{ notesMarkdown: string }>(`/courses/${encodeURIComponent(course.slug)}/lessons/${encodeURIComponent(raw)}/notes`)
        .then((data) => {
          if (!cancelled && latestSelectedVideoId.current === raw) setNotes(data?.notesMarkdown ?? "");
        })
        .catch(() => {
          if (!cancelled && latestSelectedVideoId.current === raw) {
            setNotes(null);
            setNotesError(true);
          }
        })
        .finally(() => {
          if (!cancelled && latestSelectedVideoId.current === raw) setNotesLoading(false);
        });
    } catch {}
    return () => {
      cancelled = true;
    };
  }, [course.slug, course.videos, lessonLocked, status]);

  // Authenticated account progress: fetch and resume at next uncompleted lesson
  useEffect(() => {
    if (status !== "authenticated") return;
    let cancelled = false;
    void apiClient
      .request<{ lessons: Record<string, boolean>; syllabus: Record<string, boolean> }>(
        `/learning/courses/${encodeURIComponent(course.id)}/progress`
      )
      .then((data) => {
        if (!cancelled && data) {
          setProgress(data.lessons ?? {});
          setSyllabusDone(data.syllabus ?? {});

          // Resume returning student at their next lesson if not URL-locked
          if (!lessonLocked && course.videos.length > 0) {
            const pick = pickNextLesson(course.videos, data.lessons ?? {});
            const next = pick && pick.state === "next" ? pick.lesson : null;
            if (next && next.id !== activeVideoId) {
              setActiveVideoId(next.id);
              setTab(next.youtubeId ? "video" : "notes");
              latestSelectedVideoId.current = next.id;
              setNotesLoading(true);
              setNotesError(false);
              apiClient
                .request<{ notesMarkdown: string }>(
                  `/courses/${encodeURIComponent(course.slug)}/lessons/${encodeURIComponent(next.id)}/notes`
                )
                .then((res) => {
                  if (!cancelled && latestSelectedVideoId.current === next.id) {
                    setNotes(res?.notesMarkdown ?? "");
                  }
                })
                .catch(() => {
                  if (!cancelled && latestSelectedVideoId.current === next.id) {
                    setNotes(null);
                    setNotesError(true);
                  }
                })
                .finally(() => {
                  if (!cancelled && latestSelectedVideoId.current === next.id) {
                    setNotesLoading(false);
                  }
                });
            }
          }
        }
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [course.id, course.slug, course.videos, lessonLocked, status]);

  async function selectVideo(video: Video) {
    setActiveVideoId(video.id);
    latestSelectedVideoId.current = video.id;
    setTab(!isWrittenCourse && video.youtubeId ? "video" : "notes");
    setNotes(video.notesMarkdown ?? null);
    setNotesError(false);
    try {
      localStorage.setItem(`unbookstep:course:${course.slug}:video`, video.id);
    } catch {}
    try {
      const url = new URL(window.location.href);
      url.searchParams.set("lesson", String(video.order));
      window.history.replaceState(window.history.state, "", url);
    } catch {}

    if (video.notesMarkdown) {
      setNotes(video.notesMarkdown);
      return;
    }

    if (video.id === course.videos[0]?.id && initialNotes) {
      setNotes(initialNotes);
      return;
    }

    setNotesLoading(true);
    try {
      const data = await apiClient.request<{ notesMarkdown: string }>(
        `/courses/${encodeURIComponent(course.slug)}/lessons/${encodeURIComponent(video.id)}/notes`
      );
      if (latestSelectedVideoId.current === video.id) {
        setNotes(data.notesMarkdown || video.notesMarkdown || "");
      }
    } catch {
      if (latestSelectedVideoId.current === video.id) {
        if (video.notesMarkdown) {
          setNotes(video.notesMarkdown);
          setNotesError(false);
        } else {
          setNotes(null);
          setNotesError(true);
        }
      }
    } finally {
      if (latestSelectedVideoId.current === video.id) {
        setNotesLoading(false);
      }
    }
  }

  // Auto-hide the "please sign in" notice after a few seconds.
  useEffect(() => {
    if (!signInPrompt) return;
    const timer = window.setTimeout(() => setSignInPrompt(false), 7000);
    return () => window.clearTimeout(timer);
  }, [signInPrompt]);

  async function toggleComplete(video: Video) {
    if (status === "loading") return false;
    if (!session?.user) {
      setSignInPrompt(true);
      return false;
    }
    const next = !progress[video.id];
    setSavingId(video.id);
    setProgress((p) => ({ ...p, [video.id]: next }));
    try {
      await apiClient.request(`/learning/lessons/${encodeURIComponent(video.id)}/progress`, {
        method: "PUT",
        body: JSON.stringify({ isCompleted: next }),
      });
      return true;
    } catch {
      setProgress((p) => ({ ...p, [video.id]: !next }));
      return false;
    } finally {
      setSavingId(null);
    }
  }

  async function toggleTopics(keys: string[], value: boolean) {
    if (status === "loading") return;
    if (!session?.user) {
      setSignInPrompt(true);
      return;
    }
    const before = syllabusDone;
    setSyllabusDone((d) => {
      const n = { ...d };
      for (const k of keys) {
        if (value) n[k] = true;
        else delete n[k];
      }
      return n;
    });
    try {
      await apiClient.request(`/learning/courses/${encodeURIComponent(course.id)}/syllabus-progress`, {
        method: "PUT",
        body: JSON.stringify({ keys, isCompleted: value }),
      });
    } catch {
      setSyllabusDone(before);
    }
  }

  function openLessonByOrder(order: number) {
    const video = course.videos.find((v) => v.order === order);
    if (!video) return;
    setView("learn");
    setTab("video");
    selectVideo(video);
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  async function completeAndNext() {
    if (!activeVideo || !nextVideo) return;
    if (!progress[activeVideo.id]) {
      const ok = await toggleComplete(activeVideo);
      if (!ok) return;
    }
    await selectVideo(nextVideo);
  }

  if (!activeVideo) {
    return (
      <div className="empty-state">
        <span>Coming soon</span>
        <h2>Videos are being added.</h2>
        <p>This course&rsquo;s syllabus is being prepared.</p>
      </div>
    );
  }

  const isCurrentDone = Boolean(progress[activeVideo.id]);
  const hasNextLesson = Boolean(nextVideo);

  const startLabel = formatStart(course.startDate);

  return (
    <>
    <div className="cv">
      <CourseHero
        title={course.title}
        tagline={course.tagline}
        description={course.description}
        format={course.format ?? null}
        language={course.language}
        dates={startLabel ? [startLabel] : []}
        mentor={mentor}
        playlistUrl={course.playlistUrl}
      />

      {hasSyllabus ? (
        <div className="course-view-switch" role="group" aria-label="Course view">
          <button type="button" aria-pressed={view === "learn"} onClick={() => setView("learn")}>
            <Play size={14} /> Lessons
          </button>
          <button type="button" aria-pressed={view === "syllabus"} onClick={() => setView("syllabus")}>
            <ListChecks size={14} /> Syllabus
          </button>
        </div>
      ) : null}

      {view === "syllabus" && hasSyllabus ? (
        <SyllabusView
          syllabus={syllabus}
          courseTitle={course.title}
          courseSlug={course.slug}
          done={syllabusDone}
          onToggle={toggleTopics}
          onOpenLesson={openLessonByOrder}
          lessonOrders={course.videos.map((v) => v.order)}
        />
      ) : (
        <div className="cv-shell" data-collapsed={collapsed || undefined} data-motion={railReady || undefined}>
          <aside className="cv-side" id="course-lessons" aria-label={isWrittenCourse ? "Chapters" : "Lessons"}>
            <div className="cv-side-head">
              <div className="cv-side-title">
                <h2>{isWrittenCourse ? "Chapters" : "Lessons"}</h2>
                <span>{course.videos.length}</span>
              </div>
              <button
                type="button"
                className="cv-dock"
                onClick={toggleRail}
                aria-expanded={!collapsed}
                aria-controls="course-lessons"
                aria-keyshortcuts="["
                title={collapsed ? "Show lessons  [" : "Hide lessons  ["}
              >
                <DockIcon />
                <span className="cv-dock-label">{collapsed ? "Show" : "Hide"}</span>
                <kbd aria-hidden="true">[</kbd>
              </button>
            </div>

            <div className="cv-side-progress">
              {status === "authenticated" ? (
                <>
                  <p>
                    <strong>{completedCount}</strong> of {course.videos.length} complete
                  </p>
                  <div className="cv-track" aria-hidden="true">
                    <span style={{ width: `${pct}%` }} />
                  </div>
                </>
              ) : status === "unauthenticated" ? (
                <button type="button" className="cv-signin" onClick={() => signIn(undefined, { callbackUrl: window.location.pathname })}>
                  Sign in to track progress
                </button>
              ) : null}
            </div>

            <ol className="cv-list">
              {course.videos.map((v, index) => {
                const isActive = v.id === activeVideo.id;
                const isDone = !!progress[v.id];
                const duration = formatDuration(v.durationSecs);
                return (
                  <li key={v.id} className="cv-item" data-active={isActive || undefined} data-done={isDone || undefined}>
                    <button
                      type="button"
                      className="cv-check"
                      onClick={() => toggleComplete(v)}
                      aria-label={isDone ? "Mark lesson as incomplete" : "Mark lesson as complete"}
                      disabled={savingId === v.id}
                    >
                      {isDone ? <Check /> : <Circle />}
                    </button>
                    <button
                      type="button"
                      className="cv-open"
                      onClick={() => selectVideo(v)}
                      aria-current={isActive ? "true" : undefined}
                      title={v.title}
                    >
                      <span className="cv-num">{String(index + 1).padStart(2, "0")}</span>
                      <span className="cv-name">{v.title}</span>
                      {duration ? <span className="cv-dur">{duration}</span> : null}
                    </button>
                  </li>
                );
              })}
            </ol>

            <button type="button" className="cv-edge" onClick={toggleRail} tabIndex={-1} aria-hidden="true">
              <ChevronLeft size={16} strokeWidth={2.4} />
            </button>
          </aside>

          <section className="cv-stage">
            <div className="cv-tabs" role="tablist">
              {!isWrittenCourse && hasVideo && (
                <button
                  type="button"
                  role="tab"
                  aria-selected={shownTab === "video"}
                  className="cv-tab"
                  onClick={() => setTab("video")}
                >
                  <Play size={14} /> Video
                </button>
              )}
              <button
                type="button"
                role="tab"
                aria-selected={shownTab === "notes"}
                className="cv-tab"
                onClick={() => setTab("notes")}
              >
                <NotebookPen size={14} /> {isWrittenCourse ? "Written Tutorial" : hasVideo ? "Notes" : "Written lesson"}
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={shownTab === "mine"}
                className="cv-tab"
                onClick={() => setTab("mine")}
              >
                My notes
              </button>
              <span className="cv-tab-meta">
                <span>
                  {isWrittenCourse ? "Chapter" : "Lesson"} {activeIndex + 1} of {course.videos.length}
                </span>
              {!isWrittenCourse && activeVideo?.youtubeId ? (
                <a
                  className="cv-yt"
                  href={`https://www.youtube.com/watch?v=${activeVideo.youtubeId}`}
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  Open on YouTube <ExternalLink />
                </a>
              ) : null}
              </span>
            </div>

            {shownTab === "video" ? (
              <div className="cv-video" role="tabpanel">
                <div className="video-embed">
                  <YouTubeEmbed key={activeVideo.youtubeId} videoId={activeVideo.youtubeId ?? ""} title={activeVideo.title} />
                </div>
                <div className="cv-lesson-head">
                  <span className="cv-kicker">Lesson {String(activeIndex + 1).padStart(2, "0")}</span>
                  <h2>{activeVideo.title}</h2>
                  {activeVideo.description ? <p>{activeVideo.description}</p> : null}
                </div>
                <div className="lesson-navigation">
                  <button
                    type="button"
                    className="button button-ghost button-sm"
                    disabled={!previousVideo}
                    onClick={() => previousVideo && selectVideo(previousVideo)}
                  >
                    <ArrowLeft /> Previous
                  </button>

                  {/* Unambiguous lesson completion buttons */}
                  {!isCurrentDone && hasNextLesson ? (
                    <button
                      type="button"
                      className="button button-primary lesson-complete"
                      disabled={savingId === activeVideo.id}
                      onClick={completeAndNext}
                    >
                      Mark complete &amp; next <ArrowRight />
                    </button>
                  ) : !isCurrentDone && !hasNextLesson ? (
                    <button
                      type="button"
                      className="button button-primary lesson-complete"
                      disabled={savingId === activeVideo.id}
                      onClick={() => toggleComplete(activeVideo)}
                    >
                      Mark lesson complete <Check />
                    </button>
                  ) : isCurrentDone && hasNextLesson ? (
                    <button
                      type="button"
                      className="button button-ghost lesson-complete"
                      onClick={() => selectVideo(nextVideo)}
                    >
                      Next lesson <ArrowRight />
                    </button>
                  ) : (
                    <button
                      type="button"
                      className="button button-ghost lesson-complete"
                      disabled={savingId === activeVideo.id}
                      onClick={() => toggleComplete(activeVideo)}
                    >
                      Completed &#10003; &middot; Undo
                    </button>
                  )}

                  <button
                    type="button"
                    className="button button-ghost button-sm"
                    disabled={!nextVideo}
                    onClick={() => nextVideo && selectVideo(nextVideo)}
                  >
                    Next <ArrowRight />
                  </button>
                </div>
              </div>
            ) : shownTab === "mine" ? (
              <div className="cv-notes" role="tabpanel">
                <MyNotes
                  videoId={activeVideo.id}
                  signedIn={Boolean(session?.user)}
                  loadingSession={status === "loading"}
                  onSignIn={() => signIn(undefined, { callbackUrl: window.location.pathname })}
                />
              </div>
            ) : (
              <div className="cv-notes" role="tabpanel">
                {notesLoading ? (
                  <p className="notes-loading">Loading notes&hellip;</p>
                ) : notesError ? (
                  <div className="notes-empty-state">
                    <span>Couldn&rsquo;t load notes</span>
                    <p>We couldn&rsquo;t load the written notes for this lesson. Please check your connection and try again.</p>
                    <button type="button" className="button button-ghost button-sm mt-3" onClick={() => selectVideo(activeVideo)}>
                      Retry
                    </button>
                  </div>
                ) : notes ? (
                  <>
                    <Markdown source={notes} variant="compact" storageKey={`${course.slug}/${activeVideo.id}`} />
                    {mentor && (
                      <MentorProfileCard
                        mentor={mentor}
                        roleLabel="Taught by"
                        dateSummary={formatStart(course.startDate)}
                      />
                    )}

                    <div className="lesson-navigation cv-nav">
                      <button
                        type="button"
                        className="button button-ghost button-sm"
                        disabled={!previousVideo}
                        onClick={() => previousVideo && selectVideo(previousVideo)}
                      >
                        <ArrowLeft /> Previous {isWrittenCourse ? "Chapter" : "Lesson"}
                      </button>

                      {!isCurrentDone && hasNextLesson ? (
                        <button
                          type="button"
                          className="button button-primary lesson-complete"
                          disabled={savingId === activeVideo.id}
                          onClick={completeAndNext}
                        >
                          Mark complete &amp; next <ArrowRight />
                        </button>
                      ) : !isCurrentDone && !hasNextLesson ? (
                        <button
                          type="button"
                          className="button button-primary lesson-complete"
                          disabled={savingId === activeVideo.id}
                          onClick={() => toggleComplete(activeVideo)}
                        >
                          Mark complete <Check />
                        </button>
                      ) : isCurrentDone && hasNextLesson ? (
                        <button
                          type="button"
                          className="button button-ghost lesson-complete"
                          onClick={() => selectVideo(nextVideo)}
                        >
                          Next {isWrittenCourse ? "Chapter" : "Lesson"} <ArrowRight />
                        </button>
                      ) : (
                        <button
                          type="button"
                          className="button button-ghost lesson-complete"
                          disabled={savingId === activeVideo.id}
                          onClick={() => toggleComplete(activeVideo)}
                        >
                          Completed &#10003; &middot; Undo
                        </button>
                      )}

                      <button
                        type="button"
                        className="button button-ghost button-sm"
                        disabled={!nextVideo}
                        onClick={() => nextVideo && selectVideo(nextVideo)}
                      >
                        Next <ArrowRight />
                      </button>
                    </div>
                  </>
                ) : (
                  <div className="notes-empty-state">
                    <span>No notes yet</span>
                    <p>Written notes for this lesson will appear here when they are published from the course studio.</p>
                  </div>
                )}
              </div>
            )}
          </section>
        </div>
      )}

    </div>

      <StudyAssistant
        courseTitle={course.title}
        active={{ id: activeVideo.id, order: activeVideo.order, title: activeVideo.title }}
        onOpenLesson={openLessonByOrder}
      />

      {signInPrompt ? (
        <div className="signin-toast" role="status" aria-live="polite">
          <div className="signin-toast-text">
            <strong>Please sign in first</strong>
            <span>Sign in to mark lessons complete and save your progress.</span>
          </div>
          <button type="button" className="signin-toast-action" onClick={() => signIn(undefined, { callbackUrl: window.location.pathname })}>
            Sign in
          </button>
          <button type="button" className="signin-toast-close" onClick={() => setSignInPrompt(false)} aria-label="Dismiss">
            <X size={14} />
          </button>
        </div>
      ) : null}
    </>
  );
}
