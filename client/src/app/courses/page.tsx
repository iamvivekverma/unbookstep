import { Suspense } from "react";
import { fetchCoursesResult } from "@/api/server";
import CourseCatalog from "@/components/CourseCatalog";

export const metadata = {
  title: "Courses",
  alternates: { canonical: "/courses" },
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
  const result = await fetchCoursesResult();
  const courses = result.status === "ok" ? result.data : [];

  return (
    <div className="inner-page">
      <div className="page-hero">
        <span className="eyebrow">Curriculum</span>
        <h1>Everything you need to keep building.</h1>
        <p>
          Video courses, written tutorials and hands-on tracks from mentors, across engineering topics.
        </p>
      </div>

      {result.status === "error" ? (
        <div className="empty-state" role="alert">
          <span>Service unavailable</span>
          <h2>Courses could not be loaded right now.</h2>
          <p>The catalog service took too long or returned an error. Refresh this page in a moment.</p>
        </div>
      ) : courses.length > 0 ? (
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
