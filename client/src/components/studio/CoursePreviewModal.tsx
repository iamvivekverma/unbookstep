"use client";

import { useEffect, useState } from "react";
import { BookOpen, Play, X } from "lucide-react";
import Markdown from "../markdown/Markdown";
import { parseSyllabus } from "@/lib/syllabus";
import { parseYouTubeId, formatDuration } from "@/lib/youtube";
import type { StudioLesson } from "@/lib/admin/lesson-form";

type PreviewProps = {
  open: boolean;
  onClose: () => void;
  title: string;
  tagline: string;
  description: string;
  format: "video" | "written" | "both";
  language: string;
  syllabusMarkdown: string;
  lessons: StudioLesson[];
  initialLessonId?: string | null;
  fetchLessonNotes?: (lessonId: string) => Promise<string | null>;
};

export default function CoursePreviewModal({
  open,
  onClose,
  title,
  tagline,
  description,
  format,
  language,
  syllabusMarkdown,
  lessons,
  initialLessonId,
  fetchLessonNotes,
}: PreviewProps) {
  const ordered = [...lessons].sort((a, b) => a.order - b.order);
  const [selectedId, setSelectedId] = useState<string>(initialLessonId || ordered[0]?.id || "");
  const [loadedNotes, setLoadedNotes] = useState<Record<string, string | null>>({});
  const [loadingNotes, setLoadingNotes] = useState(false);

  useEffect(() => {
    if (!open) return;
    setSelectedId(initialLessonId || ordered[0]?.id || "");
    setLoadedNotes({});
  }, [open, initialLessonId]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!open || !fetchLessonNotes || !selectedId) return;
    const current = ordered.find((l) => l.id === selectedId);
    if (!current || current.notesMarkdown !== null || current.id in loadedNotes) return;
    if (!current.hasNotes) {
      setLoadedNotes((prev) => ({ ...prev, [current.id]: null }));
      return;
    }
    let active = true;
    setLoadingNotes(true);
    fetchLessonNotes(current.id)
      .then((notes) => {
        if (active) setLoadedNotes((prev) => ({ ...prev, [current.id]: notes }));
      })
      .catch(() => {
        if (active) setLoadedNotes((prev) => ({ ...prev, [current.id]: null }));
      })
      .finally(() => {
        if (active) setLoadingNotes(false);
      });
    return () => {
      active = false;
    };
  }, [open, selectedId, fetchLessonNotes, ordered, loadedNotes]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  if (!open) return null;

  const active = ordered.find((l) => l.id === selectedId) ?? ordered[0] ?? null;
  const activeNotes = active ? (active.notesMarkdown ?? loadedNotes[active.id] ?? null) : null;
  const syllabus = parseSyllabus(syllabusMarkdown);
  const ytId = active?.youtubeId ? parseYouTubeId(active.youtubeId) : null;

  return (
    <div className="fixed inset-0 z-[320] flex items-center justify-center p-4 sm:p-6">
      <div className="fixed inset-0 bg-black/55 backdrop-blur-sm" onClick={onClose} />
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Student preview"
        className="relative z-10 flex max-h-[90vh] w-full max-w-5xl flex-col overflow-hidden rounded-3xl border border-[var(--line)] bg-[var(--bg)] shadow-2xl"
      >
        <header className="flex items-center justify-between gap-4 border-b border-[var(--line-soft)] bg-[var(--surface)] px-6 py-4">
          <div>
            <span className="eyebrow">Student preview (includes drafts)</span>
            <h2 className="text-lg font-bold text-ink">{title || "Untitled course"}</h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="button button-ghost button-xs"
            aria-label="Close preview"
          >
            <X size={15} /> Close
          </button>
        </header>

        <div className="grid flex-1 grid-cols-1 overflow-y-auto md:grid-cols-[270px_1fr]">
          <aside className="border-b border-[var(--line-soft)] bg-[var(--surface)] p-4 md:border-r md:border-b-0">
            <div className="mb-3 flex flex-wrap gap-1.5 text-[11px] font-semibold text-muted">
              <span className="rounded-full border border-[var(--line)] px-2.5 py-0.5">{format}</span>
              {language ? <span className="rounded-full border border-[var(--line)] px-2.5 py-0.5">{language}</span> : null}
            </div>
            <h3 className="mb-2 text-xs font-bold uppercase tracking-wider text-muted">
              Lessons ({ordered.length})
            </h3>
            {ordered.length === 0 ? (
              <p className="text-xs text-muted">No lessons added yet.</p>
            ) : (
              <ol className="space-y-1">
                {ordered.map((l, idx) => (
                  <li key={l.id}>
                    <button
                      type="button"
                      onClick={() => setSelectedId(l.id)}
                      className={`flex w-full items-start gap-2 rounded-xl px-3 py-2 text-left text-xs transition ${
                        active?.id === l.id
                          ? "bg-[var(--ink)] text-[var(--bg)]"
                          : "text-ink hover:bg-[var(--nav-hover)]"
                      }`}
                    >
                      <span className="font-mono opacity-70">{String(idx + 1).padStart(2, "0")}</span>
                      <span className="flex-1 truncate font-medium">{l.title}</span>
                      {!l.isPublished ? (
                        <span className="rounded px-1 text-[10px] opacity-75">Draft</span>
                      ) : null}
                    </button>
                  </li>
                ))}
              </ol>
            )}

            {syllabus.modules.length > 0 ? (
              <div className="mt-6 border-t border-[var(--line-soft)] pt-4">
                <h3 className="mb-2 text-xs font-bold uppercase tracking-wider text-muted">
                  Syllabus ({syllabus.modules.length} modules)
                </h3>
                <ul className="space-y-2 text-xs text-muted">
                  {syllabus.modules.map((m) => (
                    <li key={m.key}>
                      <strong className="block text-ink">{m.title}</strong>
                      <span>{m.topics.length} topics</span>
                    </li>
                  ))}
                </ul>
              </div>
            ) : null}
          </aside>

          <div className="space-y-6 p-6">
            <div className="rounded-2xl border border-[var(--line-soft)] bg-[var(--surface)] p-5">
              <p className="text-sm font-medium text-ink">{tagline || "Add a course tagline"}</p>
              {description ? <p className="mt-2 whitespace-pre-wrap text-sm text-muted">{description}</p> : null}
            </div>

            {active ? (
              <div className="space-y-4">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="inline-flex items-center gap-1 rounded-full bg-ink/5 px-2.5 py-1 text-xs font-medium text-ink">
                    {active.kind === "video" ? <Play size={12} /> : <BookOpen size={12} />}
                    {active.kind === "video" ? "Video lesson" : "Written lesson"}
                  </span>
                  {!active.isPublished ? (
                    <span className="rounded-full border border-danger/30 bg-danger/10 px-2.5 py-1 text-xs font-medium text-danger">
                      Draft lesson (hidden from catalog until published)
                    </span>
                  ) : null}
                  {active.durationSecs ? (
                    <span className="text-xs text-muted">{formatDuration(active.durationSecs)}</span>
                  ) : null}
                </div>
                <h3 className="text-2xl font-bold tracking-tight text-ink">{active.title}</h3>
                {active.description ? <p className="text-sm text-muted">{active.description}</p> : null}

                {active.kind === "video" ? (
                  ytId ? (
                    <div className="aspect-video overflow-hidden rounded-2xl border border-[var(--line)] bg-black">
                      <iframe
                        title={active.title}
                        src={`https://www.youtube-nocookie.com/embed/${ytId}`}
                        className="h-full w-full"
                        allowFullScreen
                      />
                    </div>
                  ) : (
                    <div className="rounded-2xl border border-dashed border-[var(--line)] p-8 text-center text-sm text-muted">
                      No YouTube link added to this draft video yet.
                    </div>
                  )
                ) : null}

                {loadingNotes ? (
                  <p className="text-sm text-muted">Loading lesson notes…</p>
                ) : activeNotes?.trim() ? (
                  <div className="rounded-2xl border border-[var(--line-soft)] bg-[var(--surface)] p-5 sm:p-7">
                    <Markdown source={activeNotes} title={active.title} variant="article" />
                  </div>
                ) : (
                  <p className="text-sm text-muted">No written notes in this lesson yet.</p>
                )}
              </div>
            ) : (
              <p className="text-sm text-muted">Create your first lesson to see how students will experience it.</p>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
