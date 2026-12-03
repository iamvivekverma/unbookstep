import type { MetadataRoute } from "next";
import { fetchCourseOutline, listCourses } from "@/api/server";
import { courseHref, lessonHref } from "@/lib/reader/urls";

export const dynamic = "force-dynamic";

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const base = (process.env.NEXT_PUBLIC_SITE_URL ?? "http://localhost:3000").replace(/\/$/, "");
  const staticRoutes = ["/", "/courses", "/community", "/mentor", "/mentor/apply", "/contribute", "/about", "/privacy", "/terms"];
  const courses = await listCourses();
  // A written tutorial opens on its first lesson, so only its lessons are listed (below), not the course address.
  const courseRoutes = courses.filter((course) => course.format !== "written").map((course) => courseHref(course.slug));

  // Every lesson of a written tutorial has its own page, and is worth being found by search engines.
  const written = courses.filter((course) => course.format === "written");
  const outlines = await Promise.all(written.map((course) => fetchCourseOutline(course.slug)));
  const lessonRoutes = outlines.flatMap((outline, index) =>
    outline.status === "ok" ? outline.data.lessons.map((lesson) => lessonHref(written[index].slug, lesson.slug)) : []
  );

  const now = new Date();
  return [
    ...[...staticRoutes, ...courseRoutes].map((path) => ({ url: `${base}${path}`, lastModified: now })),
    ...lessonRoutes.map((path) => ({ url: `${base}${path}`, lastModified: now })),
  ];
}
