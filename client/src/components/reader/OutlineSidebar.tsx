"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { Check, Circle } from "lucide-react";
import { lessonHref } from "@/lib/reader/urls";
import { filterLessons, groupSections, progressOf, sectionProgress, type Completed, type OutlineLesson } from "@/lib/reader/outline";
import { formatReadingTime } from "@/lib/reader/reading-time";
import { IconChevron, IconSearch } from "./icons";
import SidebarToggle, { SidebarEdge } from "./SidebarToggle";

type Props = {
  course: { slug: string; title: string };
  lessons: OutlineLesson[];
  currentId: string;
  completed: Completed;
  progress: "signed-out" | "loading" | "ready";
  savingId?: string | null;
  onToggleDone: (lessonId: string) => void;
  onSignIn: () => void;
  onNavigate?: () => void;
  variant?: "rail" | "drawer";
};

const FILTER_FROM = 9;

export default function OutlineSidebar({
  course,
  lessons,
  currentId,
  completed,
  progress,
  savingId,
  onToggleDone,
  onSignIn,
  onNavigate,
  variant = "rail",
}: Props) {
  const [query, setQuery] = useState("");
  const sections = useMemo(() => groupSections(lessons), [lessons]);
  const stats = useMemo(() => progressOf(lessons, completed), [lessons, completed]);
  const numbers = useMemo(() => new Map(lessons.map((lesson, index) => [lesson.id, index + 1])), [lessons]);
  const currentSection = sections.find((section) => section.lessons.some((lesson) => lesson.id === currentId))?.id;

  const [collapsed, setCollapsed] = useState<Record<string, boolean>>(() => {
    if (sections.length <= 3 || lessons.length <= 12) return {};
    return Object.fromEntries(sections.filter((section) => section.id !== currentSection).map((section) => [section.id, true]));
  });
  useEffect(() => {
    if (currentSection) setCollapsed((state) => (state[currentSection] ? { ...state, [currentSection]: false } : state));
  }, [currentSection]);

  const filtering = query.trim().length > 0;
  const visible = filtering ? filterLessons(lessons, query) : lessons;
  const visibleIds = new Set(visible.map((lesson) => lesson.id));
  const rail = variant === "rail";

  return (
    <nav className="reader-sidebar cv-side" aria-label="Course contents">
      <div className="cv-side-head">
        <div className="cv-side-title">
          <h2>Lessons</h2>
          <span>{lessons.length}</span>
        </div>
        {rail ? <SidebarToggle /> : null}
      </div>

      <div className="rd-course">
        <span>{course.title}</span>
      </div>

      <div className="cv-side-progress">
        {progress === "ready" ? (
          <>
            <p>
              <strong>{stats.done}</strong> of {stats.total} complete
            </p>
            <div className="cv-track" role="progressbar" aria-label="Your progress" aria-valuemin={0} aria-valuemax={100} aria-valuenow={stats.percent}>
              <span style={{ width: `${stats.percent}%` }} />
            </div>
          </>
        ) : progress === "loading" ? (
          <div aria-hidden="true">
            <span className="reader-skeleton" style={{ height: 5 }} />
            <span className="reader-skeleton" style={{ width: "55%", marginTop: 10 }} />
          </div>
        ) : (
          <button type="button" className="cv-signin" onClick={onSignIn}>
            Sign in to track progress
          </button>
        )}
      </div>

      {lessons.length >= FILTER_FROM ? (
        <div className="reader-filter">
          <IconSearch size={16} />
          <input type="search" value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Filter lessons" aria-label="Filter lessons" />
        </div>
      ) : null}

      <div className="cv-list rd-scroll">
        {filtering && visible.length === 0 ? <p className="reader-empty">No lessons match “{query.trim()}”.</p> : null}

        {sections.map((section) => {
          const lessonsHere = section.lessons.filter((lesson) => !filtering || visibleIds.has(lesson.id));
          if (lessonsHere.length === 0) return null;
          const open = filtering || !collapsed[section.id];
          const mine = sectionProgress(section, completed);
          const listId = `${section.id}-lessons${rail ? "" : "-drawer"}`;
          return (
            <div className="reader-section" key={section.id}>
              {section.title ? (
                <button
                  type="button"
                  className="reader-section-head"
                  aria-expanded={open}
                  aria-controls={listId}
                  onClick={() => setCollapsed((state) => ({ ...state, [section.id]: open }))}
                >
                  <IconChevron size={15} />
                  <span className="reader-section-title">{section.title}</span>
                  {progress === "ready" ? (
                    <span className="reader-section-count">
                      {mine.done}/{mine.total}
                    </span>
                  ) : null}
                </button>
              ) : null}
              <ol id={listId} className="rd-lessons" hidden={!open}>
                {lessonsHere.map((lesson) => {
                  const done = Boolean(completed[lesson.id]);
                  const current = lesson.id === currentId;
                  const time = formatReadingTime(lesson.readingMinutes).replace(" read", "");
                  const number = numbers.get(lesson.id) ?? 0;
                  return (
                    <li key={lesson.id} className="cv-item" data-active={current || undefined} data-done={done || undefined}>
                      <button
                        type="button"
                        className="cv-check"
                        onClick={() => onToggleDone(lesson.id)}
                        aria-label={done ? `Mark ${lesson.title} as incomplete` : `Mark ${lesson.title} as complete`}
                        disabled={savingId === lesson.id}
                      >
                        {done ? <Check /> : <Circle />}
                      </button>
                      <Link
                        className="cv-open"
                        href={lessonHref(course.slug, lesson.slug)}
                        aria-current={current ? "page" : undefined}
                        aria-label={done ? `${lesson.title} (completed)` : lesson.title}
                        title={lesson.title}
                        onClick={onNavigate}
                      >
                        <span className="cv-num">{String(number).padStart(2, "0")}</span>
                        <span className="cv-name">{lesson.title}</span>
                        {time ? <span className="cv-dur">{time}</span> : null}
                      </Link>
                    </li>
                  );
                })}
              </ol>
            </div>
          );
        })}
      </div>

      {rail ? <SidebarEdge /> : null}
    </nav>
  );
}
