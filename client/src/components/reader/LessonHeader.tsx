import Link from "next/link";
import Avatar from "@/components/Avatar";
import { formatPostDates, type AttributionMentor } from "@/components/MentorAttribution";
import { positionLabel } from "@/lib/reader/outline";
import { formatReadingTime } from "@/lib/reader/reading-time";

type Props = {
  course: {
    slug: string;
    title: string;
    language?: string | null;
    startDate?: string | null;
    createdAt?: string | null;
    updatedAt?: string | null;
  };
  lesson: {
    title: string;
    description: string | null;
    section: string | null;
    readingMinutes: number | null;
    createdAt?: string | null;
    updatedAt: string | null;
  };
  position: { index: number; total: number };
  mentor: AttributionMentor | null;
};

/** The top of a lesson article: breadcrumb, reading time, date, title, summary, compact byline. */
export default function LessonHeader({ course, lesson, position, mentor }: Props) {
  const reading = formatReadingTime(lesson.readingMinutes);
  const dates = formatPostDates({
    createdAt: lesson.createdAt ?? course.createdAt,
    updatedAt: lesson.updatedAt ?? course.updatedAt,
    startDate: course.startDate,
  });

  return (
    <header className="reader-article-head">
      <div className="reader-topline">
        <nav aria-label="Breadcrumb">
          <ol className="reader-crumbs">
            <li>
              <Link href="/courses">Courses</Link>
            </li>
            <li>
              <span>{course.title}</span>
            </li>
            {lesson.section ? (
              <li>
                <span>{lesson.section}</span>
              </li>
            ) : null}
          </ol>
        </nav>
      </div>
      <div className="reader-eyebrow">
        <span>{positionLabel(position.index, position.total)}</span>
        {reading ? <span>{reading}</span> : null}
      </div>
      <h1 className="reader-title">{lesson.title}</h1>
      {lesson.description ? <p className="reader-lead">{lesson.description}</p> : null}
      {mentor || dates.published || dates.updated ? (
        <div className="reader-meta">
          {mentor ? (
            <Link href={`/courses?mentor=${encodeURIComponent(mentor.slug)}`} className="reader-meta-author">
              <Avatar name={mentor.name} seed={mentor.slug} size={24} className="rounded-full shrink-0" />
              <span>{mentor.name}</span>
            </Link>
          ) : null}
          {dates.published ? <span>{dates.published}</span> : null}
          {dates.updated ? <span>Updated {dates.updated}</span> : null}
        </div>
      ) : null}
    </header>
  );
}
