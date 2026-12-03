"use client";

import type { CSSProperties } from "react";
import Link from "next/link";
import { ArrowUpRight, FileText, Layers, Play } from "lucide-react";
import type { CourseSummary } from "@/api/server";
import { formatReadingTime } from "@/lib/reader/reading-time";
import Avatar from "./Avatar";
import { finishFor } from "@/lib/finishes";

const FORMATS = {
  video: { label: "Video", Icon: Play },
  written: { label: "Written", Icon: FileText },
  both: { label: "Video and written", Icon: Layers },
} as const;

type CourseIndexProps = {
  courses: CourseSummary[];
  variant?: "page" | "home";
  limit?: number;
};

export default function CourseIndex({ courses, variant = "page", limit }: CourseIndexProps) {
  const visible = limit ? courses.slice(0, limit) : courses;

  return (
    <div className={`course-grid cg-${variant}`}>
      {visible.map((course) => (
        <CourseCard key={course.id} course={course} />
      ))}
    </div>
  );
}

export function CourseCard({ course }: { course: CourseSummary }) {
  const finish = finishFor(course.slug);
  const lessons = Math.max(course.videoCount, 0);
  const format = course.format ? FORMATS[course.format] : null;

  const reading = course.format === "written" && course.readingMinutes ? formatReadingTime(course.readingMinutes, "course") : "";
  const count =
    lessons === 0
      ? "Lessons coming soon"
      : `${lessons} ${lessons === 1 ? "lesson" : "lessons"}${reading ? `, ${reading} read` : ""}`;

  return (
    <article
      className="cc"
      data-course={course.slug}
      data-finish={finish.name}
      style={{ "--cc-bg": finish.bg, "--cc-fg": finish.fg } as CSSProperties}
    >
      <div className="cc-top">
        {format ? (
          <span className="cc-format">
            <format.Icon size={13} aria-hidden="true" />
            {format.label}
          </span>
        ) : (
          <span />
        )}
        <span className="cc-go" aria-hidden="true">
          <ArrowUpRight size={18} strokeWidth={2} />
        </span>
      </div>

      <div className="cc-body">
        <h3 className="cc-title">
          <Link href={`/courses/${course.slug}`} className="cc-link">
            {course.title}
          </Link>
        </h3>
        {course.tagline ? <p className="cc-tagline">{course.tagline}</p> : null}
      </div>

      <div className="cc-foot">
        {course.mentor ? (
          <span className="cc-mentor">
            <Avatar name={course.mentor.name} email={`${course.mentor.slug}@unbookstep.space`} size={24} className="rounded-full" />
            <span>{course.mentor.name}</span>
          </span>
        ) : (
          <span />
        )}
        <span className="cc-count">{count}</span>
      </div>
    </article>
  );
}
