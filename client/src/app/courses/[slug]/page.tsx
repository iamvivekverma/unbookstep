import Link from "next/link";
import { notFound, permanentRedirect, redirect } from "next/navigation";
import { fetchCourseBySlug, fetchCourseOutline } from "@/api/server";
import { parseLessonParam } from "@/lib/lesson-navigation";
import { resolveLessonRef } from "@/lib/reader/outline";
import { courseHref, lessonHref } from "@/lib/reader/urls";
import CourseViewer from "@/components/CourseViewer";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const outline = await fetchCourseOutline(slug);
  if (outline.status === "ok") {
    const canonicalSlug = outline.data.course.slug;
    return { title: outline.data.course.title, description: outline.data.course.tagline, alternates: { canonical: courseHref(canonicalSlug) } };
  }
  return { title: "Course" };
}

export default async function CourseDetailPage({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string }>;
  searchParams: Promise<{ view?: string; lesson?: string }>;
}) {
  const { slug } = await params;
  const { view, lesson } = await searchParams;

  // A written tutorial has no front page of its own: opening it opens its first lesson, and every lesson
  // has its own address (see [lesson]/page.tsx). The outline is light (no lesson text), so this costs little.
  const outline = await fetchCourseOutline(slug);
  if (outline.status === "error") throw new Error(outline.message || "Course service is currently unavailable.");
  if (outline.status === "ok" && outline.data.course.slug !== slug) {
    permanentRedirect(lesson ? `${courseHref(outline.data.course.slug)}?lesson=${encodeURIComponent(lesson)}` : courseHref(outline.data.course.slug));
  }
  if (outline.status === "ok" && outline.data.course.format === "written") {
    const { course, lessons } = outline.data;
    const wanted = resolveLessonRef(lessons, lesson ?? "");
    // An older link such as ?lesson=3 moves for good to that lesson's own address.
    if (lesson && wanted) permanentRedirect(lessonHref(course.slug, wanted.slug));
    // The plain course address only points at "the start", which can change, so this move is not permanent.
    if (lessons[0]) redirect(lessonHref(course.slug, lessons[0].slug));
    return (
      <div className="inner-page mx-auto w-[min(640px,calc(100%-40px))] pt-28 pb-24 text-center">
        <h1 className="text-[clamp(28px,4vw,40px)] font-bold tracking-tight text-ink">{course.title}</h1>
        <p className="mt-4 text-[16px] leading-relaxed text-muted">The lessons of this tutorial are still being written. Please check back soon.</p>
        <Link href="/courses" className="button button-primary mt-8 inline-flex">
          Browse courses
        </Link>
      </div>
    );
  }

  const result = await fetchCourseBySlug(slug);
  if (result.status === "not_found") notFound();
  if (result.status === "error") throw new Error(result.message || "Course service is currently unavailable.");
  const course = result.data;
  if (course.slug !== slug) {
    permanentRedirect(lesson ? `${courseHref(course.slug)}?lesson=${encodeURIComponent(lesson)}` : courseHref(course.slug));
  }

  // Which lesson to open. A link that names one (?lesson=4) wins and stays put. Otherwise a signed-in
  // student with progress starts at their next lesson instead of lesson 1.
  let startLessonId: string | undefined;
  let lessonLocked = false;
  const wanted = parseLessonParam(lesson);
  if (wanted !== null) {
    const match = course.videos.find((v) => v.order === wanted);
    if (match) {
      startLessonId = match.id;
      lessonLocked = true;
    }
  }
  const startVideo = course.videos.find((v) => v.id === startLessonId) ?? course.videos[0];

  return (
    <div className="cv-bleed">
      <div className="course-page">
        <CourseViewer
        course={course}
        initialProgress={{}}
        initialNotes={startVideo?.notesMarkdown ?? null}
        initialLessonId={startVideo?.id}
        lessonLocked={lessonLocked}
        initialSyllabusDone={{}}
        initialView={view === "syllabus" ? "syllabus" : "learn"}
        />
      </div>
    </div>
  );
}
