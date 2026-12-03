import { Suspense } from "react";
import { listCourses } from "@/api/server";
import CourseCatalog from "@/components/CourseCatalog";

export const metadata = {
  title: "Courses",
};

export const dynamic = "force-dynamic";

export default async function CoursesPage({
  searchParams,
}: {
  searchParams?: Promise<{ format?: string; mentor?: string }>;
}) {
  const params = searchParams ? await searchParams : {};
  const initialFormat = params.format === "video" || params.format === "written" ? params.format : "all";
  const initialMentor = params.mentor?.trim() || "all";
  const courses = await listCourses();

  return (
    <div className="inner-page">
      <div className="page-hero">
        <span className="eyebrow">Curriculum</span>
        <h1>Everything you need to keep building.</h1>
        <p>
          Video courses, written tutorials and hands-on tracks from mentors, across engineering topics.
        </p>
      </div>

      {courses.length > 0 ? (
        <Suspense fallback={<div className="py-12 text-center text-muted">Loading courses...</div>}>
          <CourseCatalog courses={courses} initialFormat={initialFormat} initialMentor={initialMentor} />
        </Suspense>
      ) : (
        <div className="empty-state">
          <span>Coming soon</span>
          <h2>Courses are being prepared.</h2>
          <p>Check back soon as technical mentors publish new tracks.</p>
        </div>
      )}

      <div className="course-note">
        <p>
          Mentors publish new courses, written deep-dives and project tracks regularly. Check back often.
        </p>
      </div>
    </div>
  );
}
