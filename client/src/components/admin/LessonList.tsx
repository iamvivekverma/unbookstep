"use client";

import Link from "next/link";
import { formatDuration } from "@/lib/youtube";
import { groupBySection, type LessonKind, type StudioLesson } from "@/lib/admin/lesson-form";
import { lessonHref } from "@/lib/reader/urls";

type Props = {
  course: { slug: string; format: "video" | "written" | "both"; isPublished: boolean };
  lessons: StudioLesson[];
  busy: boolean;
  onAdd: (kind: LessonKind) => void;
  onEdit: (lesson: StudioLesson) => void;
  onDelete: (lesson: StudioLesson) => void;
  onMove: (lesson: StudioLesson, delta: -1 | 1) => void;
  onTogglePublish: (lesson: StudioLesson) => void;
};

/** The lessons of a course, in the order and the sections students see them in. */
export default function LessonList({ course, lessons, busy, onAdd, onEdit, onDelete, onMove, onTogglePublish }: Props) {
  const groups = groupBySection(lessons);
  const noun = course.format === "written" ? "lesson" : course.format === "video" ? "video" : "lesson";
  const live = course.isPublished;

  return (
    <section className="studio-list" aria-labelledby="studio-lessons-title">
      <div className="studio-list-head">
        <h2 id="studio-lessons-title">
          {course.format === "video" ? "Videos" : "Lessons"} <span>{lessons.length}</span>
        </h2>
        <div className="studio-list-add">
          {course.format !== "video" ? (
            <button type="button" className="button button-primary button-sm" onClick={() => onAdd("article")}>
              Add {course.format === "both" ? "written lesson" : "lesson"}
            </button>
          ) : null}
          {course.format !== "written" ? (
            <button type="button" className={`button button-sm ${course.format === "both" ? "button-ghost" : "button-primary"}`} onClick={() => onAdd("video")}>
              Add video
            </button>
          ) : null}
        </div>
      </div>

      {lessons.length === 0 ? (
        <p className="studio-empty">
          No {noun}s yet. {course.format === "written" ? "Add the first one and start writing." : "Add the first one."}
        </p>
      ) : (
        groups.map((group, index) => (
          <div className="studio-group" key={`${group.title ?? "none"}-${index}`}>
            {group.title ? <h3 className="studio-group-title">{group.title}</h3> : null}
            <ol className="studio-rows">
              {group.items.map((lesson) => {
                const position = lessons.findIndex((item) => item.id === lesson.id);
                const meta =
                  lesson.kind === "video"
                    ? ["Video", formatDuration(lesson.durationSecs)].filter(Boolean).join(" · ")
                    : ["Written", lesson.readingMinutes ? `${lesson.readingMinutes} min read` : ""].filter(Boolean).join(" · ");
                return (
                  <li className="studio-row" key={lesson.id} data-draft={!lesson.isPublished || undefined}>
                    <span className="studio-row-num" aria-hidden="true">
                      {position + 1}
                    </span>
                    <button type="button" className="studio-row-main" onClick={() => onEdit(lesson)} aria-label={`Edit ${lesson.title}`}>
                      <span className="studio-row-title">{lesson.title}</span>
                      <span className="studio-row-meta">
                        {meta}
                        {!lesson.isPublished ? <span className="studio-draft"> · Draft</span> : null}
                      </span>
                    </button>
                    <div className="studio-row-actions">
                      <button type="button" className="studio-icon" onClick={() => onMove(lesson, -1)} disabled={busy || position === 0} aria-label={`Move ${lesson.title} up`} title="Move up">
                        ↑
                      </button>
                      <button type="button" className="studio-icon" onClick={() => onMove(lesson, 1)} disabled={busy || position === lessons.length - 1} aria-label={`Move ${lesson.title} down`} title="Move down">
                        ↓
                      </button>
                      <button type="button" className="studio-text" onClick={() => onTogglePublish(lesson)} disabled={busy}>
                        {lesson.isPublished ? "Unpublish" : "Publish"}
                      </button>
                      {lesson.isPublished && live && lesson.kind === "article" && course.format === "written" && lesson.slug ? (
                        <Link className="studio-text" href={lessonHref(course.slug, lesson.slug)} target="_blank" rel="noreferrer">
                          View
                        </Link>
                      ) : null}
                      <button type="button" className="studio-text is-danger" onClick={() => onDelete(lesson)} disabled={busy} aria-label={`Delete ${lesson.title}`}>
                        Delete
                      </button>
                    </div>
                  </li>
                );
              })}
            </ol>
          </div>
        ))
      )}
    </section>
  );
}
