import type { Metadata } from "next";
import { notFound, permanentRedirect, redirect } from "next/navigation";
import { fetchCourseOutline, fetchLessonPage } from "@/api/server";
import Markdown from "@/components/markdown/Markdown";
import { formatPostDates, mentorExternalLinks } from "@/components/MentorAttribution";
import LessonHeader from "@/components/reader/LessonHeader";
import TutorialReader from "@/components/reader/TutorialReader";
import { firstParagraphText, prepareArticle } from "@/lib/reader/headings";
import { parseMarkdown } from "@/lib/reader/markdown";
import { lessonHref, videoLessonHref } from "@/lib/reader/urls";

type Params = Promise<{ slug: string; lesson: string }>;

const SITE_URL = (process.env.NEXT_PUBLIC_SITE_URL ?? "http://localhost:3000").replace(/\/$/, "");

export async function generateMetadata({ params }: { params: Params }): Promise<Metadata> {
  const { slug, lesson: ref } = await params;
  const result = await fetchLessonPage(slug, ref);
  if (result.status !== "ok") return { title: "Lesson not found", robots: { index: false, follow: false } };
  const { course, lesson } = result.data;
  const description = lesson.description || firstParagraphText(parseMarkdown(lesson.body)) || undefined;
  const path = lessonHref(course.slug, lesson.slug);
  return {
    title: `${lesson.title} | ${course.title}`,
    description,
    alternates: { canonical: path },
    openGraph: { type: "article", title: lesson.title, description, url: path },
  };
}

export default async function LessonPage({ params }: { params: Params }) {
  const { slug, lesson: ref } = await params;
  const [pageResult, outlineResult] = await Promise.all([fetchLessonPage(slug, ref), fetchCourseOutline(slug)]);

  if (pageResult.status === "not_found" || outlineResult.status === "not_found") notFound();
  if (pageResult.status === "error") throw new Error(pageResult.message || "The lesson could not be loaded.");
  if (outlineResult.status === "error") throw new Error(outlineResult.message || "The course could not be loaded.");

  const { lesson, previous, next } = pageResult.data;
  const { course, lessons } = outlineResult.data;

  // Written tutorials read on this page. A video course plays its lessons on the course page.
  if (course.format !== "written") redirect(videoLessonHref(course.slug, lesson.order));
  // One address per lesson and course: an old slug, lesson number, or id moves to the canonical address.
  if (course.slug !== slug || ref !== lesson.slug) permanentRedirect(lessonHref(course.slug, lesson.slug));

  const { blocks, toc } = prepareArticle(parseMarkdown(lesson.body), { title: lesson.title });
  const index = lessons.findIndex((item) => item.id === lesson.id);
  const url = `${SITE_URL}${lessonHref(slug, lesson.slug)}`;
  const dates = formatPostDates({
    createdAt: lesson.createdAt ?? course.createdAt,
    updatedAt: lesson.updatedAt ?? course.updatedAt,
    startDate: course.startDate,
  });
  const dateSummary = dates.published ? `Published ${dates.published}` : dates.updated ? `Updated ${dates.updated}` : null;
  const mentorSameAs = course.mentor ? mentorExternalLinks(course.mentor).map((item) => item.href) : [];

  const structuredData = {
    "@context": "https://schema.org",
    "@type": "TechArticle",
    headline: lesson.title,
    description: lesson.description ?? undefined,
    url,
    mainEntityOfPage: url,
    datePublished: lesson.createdAt ?? course.createdAt ?? course.startDate ?? undefined,
    dateModified: lesson.updatedAt ?? course.updatedAt ?? undefined,
    inLanguage: course.language ?? undefined,
    author: course.mentor
      ? {
          "@type": "Person",
          name: course.mentor.name,
          url: `${SITE_URL}/courses?mentor=${encodeURIComponent(course.mentor.slug)}`,
          ...(mentorSameAs.length ? { sameAs: mentorSameAs } : {}),
        }
      : undefined,
    isPartOf: { "@type": "Course", name: course.title, url: `${SITE_URL}/courses/${slug}` },
  };

  return (
    <TutorialReader
      course={{
        id: course.id,
        slug: course.slug,
        title: course.title,
        tagline: course.tagline,
        description: course.description,
        language: course.language,
        startDate: course.startDate,
        createdAt: course.createdAt,
        updatedAt: course.updatedAt,
        readingMinutes: course.readingMinutes,
      }}
      lessons={lessons}
      lesson={{
        id: lesson.id,
        slug: lesson.slug,
        order: lesson.order,
        title: lesson.title,
        section: lesson.section,
        createdAt: lesson.createdAt,
        updatedAt: lesson.updatedAt,
      }}
      previous={previous}
      next={next}
      toc={toc}
      mentor={course.mentor ?? null}
      dateSummary={dateSummary}
      header={
        <LessonHeader
          course={{
            slug: course.slug,
            title: course.title,
            language: course.language,
            startDate: course.startDate,
            createdAt: course.createdAt,
            updatedAt: course.updatedAt,
          }}
          lesson={{
            title: lesson.title,
            description: lesson.description,
            section: lesson.section,
            readingMinutes: lesson.readingMinutes,
            createdAt: lesson.createdAt,
            updatedAt: lesson.updatedAt,
          }}
          position={{ index, total: lessons.length }}
          mentor={course.mentor ?? null}
        />
      }
    >
      {blocks.length > 0 ? (
        <Markdown blocks={blocks} variant="article" storageKey={`${slug}/${lesson.slug}`} />
      ) : (
        <p style={{ color: "var(--muted)" }}>This lesson has no text yet.</p>
      )}
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(structuredData).replace(/</g, "\\u003c") }} />
    </TutorialReader>
  );
}
