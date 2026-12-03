import Link from "next/link";
import { lessonHref } from "@/lib/reader/urls";
import { IconArrowLeft, IconArrowRight } from "./icons";

export type PagerLesson = { slug: string; title: string; section: string | null };

/** Previous and next lesson as two large cards, the way documentation sites end a page. */
export default function LessonPager({ courseSlug, previous, next }: { courseSlug: string; previous: PagerLesson | null; next: PagerLesson | null }) {
  return (
    <nav className="reader-pager" aria-label="Lesson navigation">
      {previous ? (
        <Link className="reader-pager-link is-prev" href={lessonHref(courseSlug, previous.slug)} rel="prev">
          <span className="reader-pager-label">
            <IconArrowLeft size={14} />
            Previous
          </span>
          <span className="reader-pager-title">{previous.title}</span>
          {previous.section ? <span className="reader-pager-section">{previous.section}</span> : null}
        </Link>
      ) : (
        <span className="reader-pager-link reader-pager-empty" aria-hidden="true" />
      )}
      {next ? (
        <Link className="reader-pager-link is-next" href={lessonHref(courseSlug, next.slug)} rel="next">
          <span className="reader-pager-label">
            Next
            <IconArrowRight size={14} />
          </span>
          <span className="reader-pager-title">{next.title}</span>
          {next.section ? <span className="reader-pager-section">{next.section}</span> : null}
        </Link>
      ) : (
        <span className="reader-pager-link reader-pager-empty" aria-hidden="true" />
      )}
    </nav>
  );
}
