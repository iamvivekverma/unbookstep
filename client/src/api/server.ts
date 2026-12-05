import { DOCKER_HANDBOOK_LESSONS } from "@/lib/demo/docker-handbook";
import { headingSlug } from "@/lib/reader/headings";
import { estimateReadingMinutes } from "@/lib/reader/reading-time";
import { resolveLessonRef, type OutlineLesson } from "@/lib/reader/outline";
import { parseYouTubeId } from "@/lib/youtube";
import { timeAgo } from "@/lib/date";

type Envelope<T> = { ok: true; data: T } | { ok: false; error: { message: string } };

function resolveBaseUrl(): string {
  const internal = process.env.API_INTERNAL_URL?.trim();
  if (internal) return internal.replace(/\/$/, "");
  const isDev = process.env.NODE_ENV !== "production";
  if (isDev) return "http://localhost:5001/api/v1";
  const publicUrl = process.env.NEXT_PUBLIC_API_URL?.trim();
  if (publicUrl) return publicUrl.replace(/\/$/, "");
  return "http://localhost:5001/api/v1";
}

const baseUrl = resolveBaseUrl();

export type FetchResult<T> =
  | { status: "ok"; data: T }
  | { status: "not_found" }
  | { status: "error"; message?: string };

async function get<T>(path: string): Promise<FetchResult<T>> {
  try {
    const timeoutSignal = typeof AbortSignal.timeout === "function" ? AbortSignal.timeout(3000) : null;
    const response = await fetch(`${baseUrl}${path}`, {
      next: { revalidate: 60 },
      signal: timeoutSignal,
    });
    if (response.status === 404) return { status: "not_found" };
    if (!response.ok) return { status: "error", message: `HTTP ${response.status}` };
    const payload = (await response.json()) as Envelope<T>;
    if (payload.ok) return { status: "ok", data: payload.data };
    return { status: "error", message: payload.error.message };
  } catch (err: any) {
    return { status: "error", message: err?.message || "Network error" };
  }
}

export type CourseSummary = {
  id: string;
  slug: string;
  title: string;
  tagline: string;
  videoCount: number;
  startDate: string | null;
  playlistUrl: string | null;
  language: string | null;
  /** What the course is made of. Shown on the course list. */
  format: "video" | "written" | "both" | null;
  /** Who teaches it. Only what the list needs. */
  mentor: { slug: string; name: string } | null;
  /** Total reading time of the written lessons, in minutes. 0 or missing for a pure video course. */
  readingMinutes?: number;
  updatedAt?: string | null;
};

export type LessonKind = "video" | "article";

/** One lesson as the video lesson page receives it (with its text). */
export type CourseVideo = {
  id: string;
  /** The lesson's address inside its course. Written lessons are opened by it: /courses/<course>/<slug>. */
  slug: string;
  kind: LessonKind;
  /** Only video lessons have one. */
  youtubeId: string | null;
  title: string;
  description: string | null;
  order: number;
  durationSecs: number | null;
  notesMarkdown: string | null;
  section: string | null;
  readingMinutes: number | null;
  createdAt?: string | null;
  updatedAt?: string | null;
};

export type CourseDetail = {
  id: string;
  slug: string;
  title: string;
  tagline: string;
  description: string;
  playlistUrl: string | null;
  startDate: string | null;
  language: string | null;
  format?: "video" | "written" | "both" | null;
  syllabusMarkdown: string | null;
  createdAt?: string | null;
  updatedAt?: string | null;
  mentor?: MentorSummary | null;
  videos: CourseVideo[];
};

export type MentorSummary = {
  id: string;
  slug: string;
  name: string;
  title: string;
  bio: string;
  avatarUrl: string | null;
  youtubeChannel: string;
  youtubeUrl: string;
  subscribers: string;
  rating: number;
  reviewsCount: number;
  topics: string[];
  social: {
    youtube?: string | null;
    github?: string | null;
    twitter?: string | null;
    linkedin?: string | null;
  };
};

type RawCourse = {
  _id: string;
  slug: string;
  title: string;
  tagline: string;
  description: string;
  playlistUrl?: string | null;
  startDate?: string | null;
  language?: string | null;
  syllabusMarkdown?: string | null;
  lessonCount?: number;
  readingMinutes?: number;
  createdAt?: string | null;
  updatedAt?: string | null;
  format?: "video" | "written" | "both" | null;
  mentorId?: RawMentor | null;
  lessons?: RawLesson[];
};

type RawLesson = {
  _id: string;
  slug?: string | null;
  kind?: LessonKind | null;
  youtubeId?: string | null;
  title: string;
  description?: string | null;
  order: number;
  section?: string | null;
  durationSecs?: number | null;
  readingMinutes?: number | null;
  notesMarkdown?: string | null;
  createdAt?: string | null;
  updatedAt?: string | null;
};

type RawMentor = {
  _id: string;
  slug: string;
  name: string;
  title: string;
  bio: string;
  avatarUrl?: string | null;
  youtubeChannel: string;
  youtubeUrl: string;
  subscribers: string;
  rating?: number;
  reviewsCount?: number;
  topics?: string[];
  social?: {
    youtube?: string | null;
    github?: string | null;
    twitter?: string | null;
    linkedin?: string | null;
  };
};

/** Demo courses and mentors exist for building the screens without a database. They are never shown on the live site. */
const DEMO_ENABLED = process.env.NODE_ENV !== "production";

const mapMentor = (mentor: RawMentor): MentorSummary => ({
  id: mentor._id,
  slug: mentor.slug,
  name: mentor.name,
  title: mentor.title,
  bio: mentor.bio,
  avatarUrl: mentor.avatarUrl ?? null,
  youtubeChannel: mentor.youtubeChannel,
  youtubeUrl: mentor.youtubeUrl,
  subscribers: mentor.subscribers,
  rating: mentor.rating ?? 0,
  reviewsCount: mentor.reviewsCount ?? 0,
  topics: mentor.topics ?? [],
  social: mentor.social ?? {},
});

/** Older lessons have no kind: a real YouTube id means video, anything else (the old "written" placeholder) means article. */
const kindOf = (lesson: { kind?: LessonKind | null; youtubeId?: string | null }): LessonKind =>
  lesson.kind === "video" || lesson.kind === "article" ? lesson.kind : parseYouTubeId(lesson.youtubeId) ? "video" : "article";

const mapVideo = (lesson: RawLesson): CourseVideo => {
  const kind = kindOf(lesson);
  return {
    id: lesson._id,
    slug: lesson.slug || `lesson-${lesson.order}`,
    kind,
    youtubeId: kind === "video" ? lesson.youtubeId ?? null : null,
    title: lesson.title,
    description: lesson.description ?? null,
    order: lesson.order,
    durationSecs: lesson.durationSecs ?? null,
    notesMarkdown: lesson.notesMarkdown ?? null,
    section: lesson.section ?? null,
    readingMinutes: lesson.readingMinutes ?? null,
    createdAt: lesson.createdAt ?? null,
    updatedAt: lesson.updatedAt ?? null,
  };
};

function mapCourseSummary(course: RawCourse): CourseSummary {
  return {
    id: course._id,
    slug: course.slug,
    title: course.title,
    tagline: course.tagline,
    videoCount: course.lessonCount ?? 0,
    startDate: course.startDate ?? null,
    playlistUrl: course.playlistUrl ?? null,
    language: course.language ?? null,
    format: course.format ?? null,
    mentor: course.mentorId ? { slug: course.mentorId.slug, name: course.mentorId.name } : null,
    readingMinutes: course.readingMinutes ?? 0,
    updatedAt: course.updatedAt ?? course.createdAt ?? null,
  };
}

export async function fetchCoursesResult(): Promise<FetchResult<CourseSummary[]>> {
  const first = await get<{ items: RawCourse[]; meta?: { totalPages?: number } }>("/courses?limit=100&page=1");
  if (first.status === "ok" && first.data.items) {
    const all = [...first.data.items];
    const totalPages = Math.min(10, Math.max(1, first.data.meta?.totalPages ?? 1));
    if (totalPages > 1) {
      const rest = await Promise.all(
        Array.from({ length: totalPages - 1 }, (_, i) => get<{ items: RawCourse[] }>(`/courses?limit=100&page=${i + 2}`))
      );
      for (const pageRes of rest) {
        if (pageRes.status === "ok" && pageRes.data.items) all.push(...pageRes.data.items);
      }
    }
    if (all.length > 0 || !DEMO_ENABLED) {
      return { status: "ok", data: all.map(mapCourseSummary) };
    }
  }
  if (DEMO_ENABLED) return { status: "ok", data: DEMO_COURSES };
  return first.status === "error" ? first : { status: "ok", data: [] };
}

export async function listCourses(): Promise<CourseSummary[]> {
  const result = await fetchCoursesResult();
  return result.status === "ok" ? result.data : [];
}

export async function fetchCourseBySlug(slug: string): Promise<FetchResult<CourseDetail>> {
  const result = await get<{ course: RawCourse }>(`/courses/${encodeURIComponent(slug)}`);
  if (result.status === "ok" && result.data.course) {
    const course = result.data.course;
    return {
      status: "ok",
      data: {
        id: course._id,
        slug: course.slug,
        title: course.title,
        tagline: course.tagline,
        description: course.description,
        playlistUrl: course.playlistUrl ?? null,
        startDate: course.startDate ?? null,
        language: course.language ?? null,
        format: course.format ?? null,
        syllabusMarkdown: course.syllabusMarkdown ?? null,
        createdAt: course.createdAt ?? course.startDate ?? null,
        updatedAt: course.updatedAt ?? null,
        mentor: course.mentorId && typeof course.mentorId === "object" ? mapMentor(course.mentorId) : null,
        videos: (course.lessons ?? []).map(mapVideo),
      },
    };
  }

  const demoCourse = DEMO_ENABLED ? DEMO_COURSE_DETAILS[slug] : undefined;
  if (demoCourse) return { status: "ok", data: demoCourse };
  return result.status === "error" ? result : { status: "not_found" };
}

/* ------------------------------------------------------------------ */
/* Written tutorials: the outline and one lesson at a time             */
/* ------------------------------------------------------------------ */

export type LessonLink = { id: string; slug: string; order: number; title: string; section: string | null };

export type CourseOutline = {
  course: Omit<CourseDetail, "videos"> & { lessonCount: number; readingMinutes: number; createdAt: string | null; updatedAt: string | null };
  lessons: OutlineLesson[];
};

export type LessonPage = {
  course: { id: string; slug: string; title: string; format: "video" | "written" | "both" | null };
  lesson: OutlineLesson & { body: string; createdAt: string | null; updatedAt: string | null };
  previous: LessonLink | null;
  next: LessonLink | null;
};

const mapOutlineLesson = (lesson: RawLesson): OutlineLesson => {
  const video = mapVideo(lesson);
  return {
    id: video.id,
    slug: video.slug,
    order: video.order,
    title: video.title,
    description: video.description,
    kind: video.kind,
    section: video.section,
    durationSecs: video.durationSecs,
    readingMinutes: video.readingMinutes,
  };
};

type RawLink = { _id: string; slug: string; order: number; title: string; section?: string | null };
const mapLink = (link: RawLink | null): LessonLink | null => (link ? { id: link._id, slug: link.slug, order: link.order, title: link.title, section: link.section ?? null } : null);

/** The course and its lessons without their text: what the sidebar, the overview page and the sitemap need. */
export async function fetchCourseOutline(slug: string): Promise<FetchResult<CourseOutline>> {
  const result = await get<{ course: RawCourse; lessons: RawLesson[] }>(`/courses/${encodeURIComponent(slug)}/outline`);
  if (result.status === "ok" && result.data.course) {
    const { course, lessons } = result.data;
    return {
      status: "ok",
      data: {
        course: {
          id: course._id,
          slug: course.slug,
          title: course.title,
          tagline: course.tagline,
          description: course.description,
          playlistUrl: course.playlistUrl ?? null,
          startDate: course.startDate ?? null,
          language: course.language ?? null,
          format: course.format ?? null,
          syllabusMarkdown: course.syllabusMarkdown ?? null,
          mentor: course.mentorId && typeof course.mentorId === "object" ? mapMentor(course.mentorId) : null,
          lessonCount: course.lessonCount ?? lessons.length,
          readingMinutes: course.readingMinutes ?? 0,
          createdAt: course.createdAt ?? course.startDate ?? null,
          updatedAt: course.updatedAt ?? null,
        },
        lessons: lessons.map(mapOutlineLesson),
      },
    };
  }
  const demo = DEMO_ENABLED ? DEMO_COURSE_DETAILS[slug] : undefined;
  if (demo) return { status: "ok", data: outlineOf(demo) };
  return result.status === "error" ? result : { status: "not_found" };
}

/** One lesson with its text, and the lessons either side of it. `ref` is the lesson's address, number or id. */
export async function fetchLessonPage(slug: string, ref: string): Promise<FetchResult<LessonPage>> {
  const result = await get<{ course: { _id: string; slug: string; title: string; format?: "video" | "written" | "both" | null }; lesson: RawLesson; previous: RawLink | null; next: RawLink | null }>(
    `/courses/${encodeURIComponent(slug)}/lessons/${encodeURIComponent(ref)}`
  );
  if (result.status === "ok" && result.data.lesson) {
    const { course, lesson, previous, next } = result.data;
    return {
      status: "ok",
      data: {
        course: { id: course._id, slug: course.slug, title: course.title, format: course.format ?? null },
        lesson: { ...mapOutlineLesson(lesson), body: lesson.notesMarkdown ?? "", createdAt: lesson.createdAt ?? null, updatedAt: lesson.updatedAt ?? null },
        previous: mapLink(previous),
        next: mapLink(next),
      },
    };
  }
  const demo = DEMO_ENABLED ? DEMO_COURSE_DETAILS[slug] : undefined;
  const page = demo ? lessonPageOf(demo, ref) : null;
  if (page) return { status: "ok", data: page };
  return result.status === "error" ? result : { status: "not_found" };
}

/** The outline of a course whose lessons are already in memory (the offline demo). */
export function outlineOf(detail: CourseDetail): CourseOutline {
  const lessons: OutlineLesson[] = detail.videos.map((video) => ({
    id: video.id, slug: video.slug, order: video.order, title: video.title, description: video.description, kind: video.kind,
    section: video.section, durationSecs: video.durationSecs, readingMinutes: video.readingMinutes,
  }));
  const { videos: _videos, ...course } = detail;
  return {
    course: {
      ...course,
      lessonCount: lessons.length,
      readingMinutes: lessons.reduce((sum, l) => sum + (l.readingMinutes ?? 0), 0),
      createdAt: detail.createdAt ?? detail.startDate ?? null,
      updatedAt: detail.updatedAt ?? null,
    },
    lessons,
  };
}

export function lessonPageOf(detail: CourseDetail, ref: string): LessonPage | null {
  const outline = outlineOf(detail).lessons;
  const found = resolveLessonRef(outline, ref);
  if (!found) return null;
  const index = outline.findIndex((lesson) => lesson.id === found.id);
  const video = detail.videos[index];
  const link = (lesson: OutlineLesson | undefined): LessonLink | null => (lesson ? { id: lesson.id, slug: lesson.slug, order: lesson.order, title: lesson.title, section: lesson.section } : null);
  return {
    course: { id: detail.id, slug: detail.slug, title: detail.title, format: detail.format ?? null },
    lesson: { ...found, body: video.notesMarkdown ?? "", createdAt: video.createdAt ?? detail.createdAt ?? detail.startDate ?? null, updatedAt: video.updatedAt ?? detail.updatedAt ?? null },
    previous: link(outline[index - 1]),
    next: link(outline[index + 1]),
  };
}

export async function getCourseBySlug(slug: string): Promise<CourseDetail | null> {
  const res = await fetchCourseBySlug(slug);
  return res.status === "ok" ? res.data : null;
}

export async function listMentors(): Promise<MentorSummary[]> {
  const result = await get<{ items: RawMentor[] }>("/mentors?limit=50");
  if (result.status === "ok" && result.data?.items?.length) {
    return result.data.items.map((mentor) => ({
      id: mentor._id,
      slug: mentor.slug,
      name: mentor.name,
      title: mentor.title,
      bio: mentor.bio,
      avatarUrl: mentor.avatarUrl ?? null,
      youtubeChannel: mentor.youtubeChannel,
      youtubeUrl: mentor.youtubeUrl,
      subscribers: mentor.subscribers,
      rating: mentor.rating ?? 0,
      reviewsCount: mentor.reviewsCount ?? 0,
      topics: mentor.topics ?? [],
      social: mentor.social ?? {},
    }));
  }
  return DEMO_ENABLED ? DEMO_MENTORS : [];
}

export type CommunityPreview = {
  id: string;
  title: string;
  replyCount: number;
  createdAt: string;
  /** Already worded for display, e.g. "3h ago". */
  ago: string;
  authorName: string | null;
};

/** The newest community questions, for the homepage. Empty when the service is down or nothing is posted yet. */
export async function listRecentPosts(limit = 3): Promise<CommunityPreview[]> {
  const result = await get<{
    items: Array<{
      id: string;
      title: string;
      replyCount?: number;
      createdAt: string;
      author?: { name?: string | null } | null;
    }>;
  }>(`/posts?limit=${Math.max(1, Math.min(limit, 10))}`);
  if (result.status !== "ok" || !Array.isArray(result.data?.items)) return [];
  return result.data.items.slice(0, limit).map((post) => ({
    id: post.id,
    title: post.title,
    replyCount: post.replyCount ?? 0,
    createdAt: post.createdAt,
    ago: timeAgo(post.createdAt),
    authorName: post.author?.name ?? null,
  }));
}

/* =====================================================================
   DEMO DATA FOR DEVELOPMENT & UI TESTING
   ===================================================================== */

export const DEMO_MENTORS: MentorSummary[] = [
  {
    id: "m-vivek",
    slug: "vivek-verma",
    name: "Vivek Verma",
    title: "Lead Architect & Founder, Un BookStep",
    bio: "Full-stack engineer building scalable web architectures and real-time platforms. Focuses on deep fundamental understanding rather than copy-pasting code.",
    avatarUrl: null,
    youtubeChannel: "@UnbookStep",
    youtubeUrl: "https://www.youtube.com/@UnbookStep",
    subscribers: "128K Subscribers",
    rating: 4.96,
    reviewsCount: 420,
    topics: ["Next.js 15", "React 19", "MERN Stack", "System Design", "DNS & Networks"],
    social: {
      youtube: "https://www.youtube.com/@UnbookStep",
      github: "https://github.com/vivekverma",
      twitter: "https://twitter.com/unbookstep",
      linkedin: "https://linkedin.com/in/vivekverma",
    },
  },
  {
    id: "m-arjun",
    slug: "arjun-nair",
    name: "Arjun Nair",
    title: "Cloud Infrastructure & DevOps Engineer",
    bio: "Senior Infrastructure Engineer teaching production Docker, Kubernetes, CI/CD pipelines, and AWS cloud architectures through realistic failure-scenario projects.",
    avatarUrl: null,
    youtubeChannel: "@DevOpsWithArjun",
    youtubeUrl: "https://www.youtube.com",
    subscribers: "85K Subscribers",
    rating: 4.92,
    reviewsCount: 285,
    topics: ["Docker", "Kubernetes", "AWS", "CI/CD", "Linux Internals"],
    social: {
      youtube: "https://www.youtube.com",
      github: "https://github.com",
      twitter: "https://twitter.com",
      linkedin: "https://linkedin.com",
    },
  },
  {
    id: "m-sneha",
    slug: "sneha-patel",
    name: "Sneha Patel",
    title: "Backend Engineer & Distributed Systems Specialist",
    bio: "Ex-Fintech distributed systems engineer. Teaches high-throughput Node.js APIs, Redis caching layers, PostgreSQL indexing, and microservice communication patterns.",
    avatarUrl: null,
    youtubeChannel: "@CodeCraftSneha",
    youtubeUrl: "https://www.youtube.com",
    subscribers: "110K Subscribers",
    rating: 4.94,
    reviewsCount: 310,
    topics: ["Node.js", "Express", "MongoDB", "Redis", "Kafka", "PostgreSQL"],
    social: {
      youtube: "https://www.youtube.com",
      github: "https://github.com",
      linkedin: "https://linkedin.com",
    },
  },
];

export const DEMO_COURSES: CourseSummary[] = [
  {
    id: "c-mern",
    slug: "mern-stack",
    title: "MERN Stack Architecture",
    tagline: "React 19, Next.js 15, Node.js and MongoDB — built project by project.",
    videoCount: 8,
    startDate: "2026-09-01",
    playlistUrl: "https://www.youtube.com/@UnbookStep",
    language: "Hindi",
    format: "both",
    mentor: { slug: "vivek-verma", name: "Vivek Verma" },
  },
  {
    id: "c-docker",
    slug: "docker-kubernetes",
    title: "Production Docker & Kubernetes Handbook",
    tagline: "A written, no-fluff guide to shipping containers: from a small image to a cluster that updates without downtime.",
    videoCount: DOCKER_HANDBOOK_LESSONS.length,
    startDate: "2026-10-01",
    playlistUrl: null,
    language: "English",
    format: "written",
    mentor: { slug: "arjun-nair", name: "Arjun Nair" },
    readingMinutes: DOCKER_HANDBOOK_LESSONS.reduce((sum, lesson) => sum + (estimateReadingMinutes(lesson.notesMarkdown) ?? 0), 0),
  },
  {
    id: "c-sysdesign",
    slug: "system-design",
    title: "System Design & Distributed Caching",
    tagline: "Deep dive into Redis caching strategies, database sharding, and real-time message streams.",
    videoCount: 6,
    startDate: "2026-10-15",
    playlistUrl: "https://www.youtube.com",
    language: "English",
    format: "video",
    mentor: { slug: "sneha-patel", name: "Sneha Patel" },
  },
  {
    id: "c-dns",
    slug: "dns",
    title: "DNS & Internet Networking",
    tagline: "How domain names actually turn into servers, end to end.",
    videoCount: 4,
    startDate: "2026-09-15",
    playlistUrl: "https://www.youtube.com/@UnbookStep",
    language: "Hindi",
    format: "both",
    mentor: { slug: "vivek-verma", name: "Vivek Verma" },
  },
];

/** The shape the sample courses are written in. normalizeDemo() gives each lesson the fields the real API adds. */
type DemoDetail = Omit<CourseDetail, "videos"> & {
  videos: Array<{
    id: string;
    youtubeId: string;
    title: string;
    description: string | null;
    order: number;
    durationSecs: number | null;
    notesMarkdown: string | null;
    section?: string | null;
  }>;
};

const RAW_DEMO_COURSE_DETAILS: Record<string, DemoDetail> = {
  "mern-stack": {
    id: "c-mern",
    slug: "mern-stack",
    title: "MERN Stack Architecture",
    tagline: "React 19, Next.js 15, Node.js and MongoDB — built project by project.",
    description: "A complete path through modern full-stack web engineering. We build the client with Next.js App Router, build a decoupled secure Express backend, and deploy with Redis and MongoDB.",
    playlistUrl: "https://www.youtube.com/@UnbookStep",
    startDate: "2026-09-01",
    language: "Hindi",
    syllabusMarkdown: `# MERN Stack Architecture\n\n### Module 1: Client Foundations\n- Welcome & Architecture Overview (lesson: 1)\n- React 19 Actions and State (lesson: 2)\n- Next.js 15 App Router & Server Components (lesson: 3)\n\n### Module 2: Secure Backend Architecture\n- Hardened Express 5 API with Redis Rate-Limiting (lesson: 4)\n- JWT Session Management & Rotation (lesson: 5)\n- MongoDB Aggregations & Schema Design (lesson: 6)\n\n### Module 3: Deployment\n- Containerizing Full-Stack Apps (lesson: 7)\n- Production CI/CD and Zero-Downtime Deployment (lesson: 8)`,
    mentor: DEMO_MENTORS[0],
    videos: [
      {
        id: "v-mern-1",
        youtubeId: "dQw4w9WgXcQ",
        title: "Lesson 1: Welcome & Architecture Overview",
        description: "Understanding decoupled web architectures, REST vs GraphQL, and project structure.",
        order: 1,
        durationSecs: 1420,
        notesMarkdown: "## Decoupled Architecture\n\nIn modern web engineering, keeping the frontend client and backend API decoupled allows:\n- Independent scaling\n- Multi-client support (web, mobile, third-party integrations)\n- Strict security boundaries using cross-origin cookies and CSRF protections.",
      },
      {
        id: "v-mern-2",
        youtubeId: "jNQXAC9IVRw",
        title: "Lesson 2: React 19 Actions and State",
        description: "Deep dive into React 19 Server Actions, useActionState, and optimized re-renders.",
        order: 2,
        durationSecs: 1850,
        notesMarkdown: "## React 19 Actions\n\nReact 19 introduces automatic pending states and optimistic updates natively via `useActionState`.",
      },
      {
        id: "v-mern-3",
        youtubeId: "dQw4w9WgXcQ",
        title: "Lesson 3: Next.js 15 App Router & Server Components",
        description: "Server-side rendering, streaming with Suspense, and metadata generation.",
        order: 3,
        durationSecs: 2100,
        notesMarkdown: "## Server vs Client Components\n\nBy default, all components inside the `app/` directory are React Server Components unless marked with `\"use client\"`.",
      },
      {
        id: "v-mern-4",
        youtubeId: "jNQXAC9IVRw",
        title: "Lesson 4: Hardened Express 5 API with Redis Rate-Limiting",
        description: "Setting up Express with Helmet security headers, CORS origin whitelisting, and Redis-backed rate limiting.",
        order: 4,
        durationSecs: 2300,
        notesMarkdown: "## Backend Security\n\nAlways enforce:\n- `helmet()` for defense-in-depth headers\n- `express-rate-limit` with Redis storage\n- Strict JSON body parsers with explicit payload limits",
      },
      {
        id: "v-mern-5",
        youtubeId: "dQw4w9WgXcQ",
        title: "Lesson 5: JWT Session Management & Rotation",
        description: "Implementing httpOnly cookie sessions, refresh token rotation, and replay detection.",
        order: 5,
        durationSecs: 1950,
        notesMarkdown: "## Token Rotation\n\nEvery time a refresh token is exchanged, generate a fresh refresh token and invalidate the old token family to prevent replay attacks.",
      },
      {
        id: "v-mern-6",
        youtubeId: "jNQXAC9IVRw",
        title: "Lesson 6: MongoDB Aggregations & Schema Design",
        description: "Writing complex aggregation pipelines, compound indexes, and ACID transactions.",
        order: 6,
        durationSecs: 2200,
        notesMarkdown: "## Indexing Best Practices\n\nCreate compound indexes following the Equality, Sort, Range (ESR) rule.",
      },
      {
        id: "v-mern-7",
        youtubeId: "dQw4w9WgXcQ",
        title: "Lesson 7: Containerizing Full-Stack Apps",
        description: "Writing multi-stage Dockerfiles and configuring docker-compose for local development.",
        order: 7,
        durationSecs: 1800,
        notesMarkdown: "## Multi-Stage Dockerfile\n\nSeparate build dependencies from production runtime to keep image sizes small and secure.",
      },
      {
        id: "v-mern-8",
        youtubeId: "jNQXAC9IVRw",
        title: "Lesson 8: Production CI/CD and Zero-Downtime Deployment",
        description: "Automated test pipelines with GitHub Actions and deploying to production cloud infrastructure.",
        order: 8,
        durationSecs: 2500,
        notesMarkdown: "## Zero-Downtime Deployment\n\nUse rolling updates or blue-green deployment strategies behind a reverse proxy.",
      },
    ],
  },
  "docker-kubernetes": {
    id: "c-docker",
    slug: "docker-kubernetes",
    title: "Production Docker & Kubernetes Handbook",
    tagline: "A written, no-fluff guide to shipping containers: from a small image to a cluster that updates without downtime.",
    description:
      "Six short written lessons on containerizing a service and running it on Kubernetes: multi-stage Dockerfiles, container networking, volumes, Deployments with rolling updates, Services and Ingress, and resource limits with autoscaling. Every lesson ends with a checklist you can verify on your own machine.",
    playlistUrl: null,
    startDate: "2026-10-01",
    language: "English",
    format: "written" as const,
    syllabusMarkdown: [
      "# Docker & Kubernetes Handbook",
      "",
      "## Container foundations",
      "- Multi-stage production Dockerfiles [v1]",
      "- Container networking and DNS [v2]",
      "- Volumes and persistent storage [v3]",
      "",
      "## Kubernetes orchestration",
      "- Deployments and rolling updates [v4]",
      "- Services and Ingress [v5]",
      "",
      "## Production readiness",
      "- Resource limits and autoscaling [v6]",
    ].join("\n"),
    mentor: DEMO_MENTORS[1],
    // "written" is the placeholder older written lessons were saved with. normalizeDemo() turns it into a written lesson.
    videos: DOCKER_HANDBOOK_LESSONS.map((lesson) => ({
      id: `v-doc-${lesson.order}`,
      youtubeId: "written",
      title: lesson.title,
      description: lesson.description,
      order: lesson.order,
      durationSecs: null,
      notesMarkdown: lesson.notesMarkdown,
      section: lesson.section,
    })),
  },
  "system-design": {
    id: "c-sysdesign",
    slug: "system-design",
    title: "System Design & Distributed Caching",
    tagline: "Deep dive into Redis caching strategies, database sharding, and real-time message streams.",
    description: "Step-by-step video lessons examining how high-scale web systems handle millions of concurrent connections using Redis, Kafka, and read-replica database pools.",
    playlistUrl: "https://www.youtube.com",
    startDate: "2026-10-15",
    language: "English",
    syllabusMarkdown: `# System Design & Distributed Caching\n\n### Module 1: Caching Patterns\n- Cache-Aside, Write-Through & Write-Behind (lesson: 1)\n- Invalidation Strategies & Thundering Herd (lesson: 2)\n\n### Module 2: High Scale & Sharding\n- Consistent Hashing & Virtual Nodes (lesson: 3)\n- Database Sharding & Read Replicas (lesson: 4)\n- Asynchronous Queues & Message Brokers (lesson: 5)\n- Designing Real-Time WebSockets (lesson: 6)`,
    mentor: DEMO_MENTORS[2],
    videos: [
      {
        id: "v-sys-1",
        youtubeId: "dQw4w9WgXcQ",
        title: "Lesson 1: Cache-Aside, Write-Through & Write-Behind",
        description: "Comparing read-heavy vs write-heavy caching strategies and trade-offs in distributed systems.",
        order: 1,
        durationSecs: 1640,
        notesMarkdown: "## Caching Strategies\n\n- **Cache-Aside (Lazy Loading):** Most common. The app reads cache; if miss, fetches from database and writes back to cache.\n- **Write-Through:** Synchronous write to cache and DB. Guarantees consistency but higher write latency.\n- **Write-Behind (Write-Back):** Writes to cache immediately; writes to DB asynchronously. High throughput, risk of data loss on cache failure.",
      },
      {
        id: "v-sys-2",
        youtubeId: "jNQXAC9IVRw",
        title: "Lesson 2: Invalidation Strategies & Thundering Herd",
        description: "Solving cache stampedes, TTL expiration waves, and probabilistic early expiration algorithms.",
        order: 2,
        durationSecs: 1780,
        notesMarkdown: "## Thundering Herd Prevention\n\nAdd random jitter to cache TTLs (`TTL = baseTTL + random(0, 300)`). Use distributed mutex locks (Redlock) so only one worker queries the database on cache miss.",
      },
      {
        id: "v-sys-3",
        youtubeId: "dQw4w9WgXcQ",
        title: "Lesson 3: Consistent Hashing & Virtual Nodes",
        description: "Minimizing key remapping when distributed servers are added or removed dynamically.",
        order: 3,
        durationSecs: 1950,
        notesMarkdown: "## Consistent Hashing\n\nVirtual nodes ensure even distribution across heterogeneous servers and prevent hotspotting.",
      },
      {
        id: "v-sys-4",
        youtubeId: "jNQXAC9IVRw",
        title: "Lesson 4: Database Sharding & Read Replicas",
        description: "Vertical vs horizontal scaling, sharding keys, cross-shard joins, and replica lag.",
        order: 4,
        durationSecs: 2100,
        notesMarkdown: "## Sharding Keys\n\nChoose sharding keys with high cardinality to distribute read/write traffic evenly.",
      },
      {
        id: "v-sys-5",
        youtubeId: "dQw4w9WgXcQ",
        title: "Lesson 5: Asynchronous Queues & Message Brokers",
        description: "Decoupling long-running workloads using Redis Streams, RabbitMQ, and Apache Kafka.",
        order: 5,
        durationSecs: 2050,
        notesMarkdown: "## Message Guarantees\n\nUnderstand At-Least-Once vs At-Most-Once delivery and why idempotency keys are essential.",
      },
      {
        id: "v-sys-6",
        youtubeId: "jNQXAC9IVRw",
        title: "Lesson 6: Designing Real-Time WebSockets",
        description: "Managing persistent connection pools, heartbeat pings, and horizontal scaling with Redis Pub/Sub.",
        order: 6,
        durationSecs: 2400,
        notesMarkdown: "## WebSocket Scaling\n\nUse a Redis Pub/Sub adapter to broadcast messages across multiple load-balanced socket servers.",
      },
    ],
  },
  "dns": {
    id: "c-dns",
    slug: "dns",
    title: "DNS & Internet Networking",
    tagline: "How domain names actually turn into servers, end to end.",
    description: "A focused, practical path through the Domain Name System — what actually happens between typing a URL and a page loading.",
    playlistUrl: "https://www.youtube.com/@UnbookStep",
    startDate: "2026-09-15",
    language: "Hindi",
    syllabusMarkdown: `# DNS & Internet Networking\n\n### Module 1: Resolution Path\n- What DNS Actually Does (lesson: 1)\n- Recursive Resolvers, Root Servers & TLDs (lesson: 2)\n\n### Module 2: Record Types & Real Config\n- A, AAAA, CNAME and MX Records (lesson: 3)\n- Propagation, TTLs and Debugging with dig (lesson: 4)`,
    mentor: DEMO_MENTORS[0],
    videos: [
      {
        id: "v-dns-1",
        youtubeId: "dQw4w9WgXcQ",
        title: "Lesson 1: What DNS Actually Does",
        description: "Why DNS exists, the journey from typing a URL to a page loading, and the vocabulary you need.",
        order: 1,
        durationSecs: 980,
        notesMarkdown: "## What DNS solves\n\nComputers address each other by IP, not by name. DNS translates human-readable domain names into IP addresses.",
      },
      {
        id: "v-dns-2",
        youtubeId: "jNQXAC9IVRw",
        title: "Lesson 2: Recursive Resolvers, Root Servers & TLDs",
        description: "The 4-step hierarchy: browser cache -> recursive resolver -> root server -> TLD server -> authoritative nameserver.",
        order: 2,
        durationSecs: 1100,
        notesMarkdown: "## The Hierarchy\n\n1. Recursive Resolver (ISP or 1.1.1.1 / 8.8.8.8)\n2. Root Nameserver (`.`)\n3. TLD Nameserver (`.com`, `.space`)\n4. Authoritative Nameserver (Cloudflare, Route53)",
      },
      {
        id: "v-dns-3",
        youtubeId: "dQw4w9WgXcQ",
        title: "Lesson 3: Core Record Types: A, AAAA, CNAME, MX",
        description: "The records you configure in production: IPv4, IPv6, alias canonical names, and mail routing.",
        order: 3,
        durationSecs: 1250,
        notesMarkdown: "## Core Record Types\n\n- `A`: Domain -> IPv4\n- `AAAA`: Domain -> IPv6\n- `CNAME`: Domain -> Alias to another domain\n- `MX`: Mail exchange priority routing\n- `TXT`: Verification (SPF, DKIM)",
      },
      {
        id: "v-dns-4",
        youtubeId: "jNQXAC9IVRw",
        title: "Lesson 4: Propagation, TTLs and Debugging with dig",
        description: "Time-to-live caching mechanisms and using `dig +trace` to diagnose resolution issues.",
        order: 4,
        durationSecs: 1350,
        notesMarkdown: "## Debugging with `dig`\n\n```bash\ndig unbookstep.space +trace\n```\n\nLower TTL prior to scheduled DNS migrations to allow swift cutovers.",
      },
    ],
  },
};

/** Gives every sample lesson what the real API adds: a kind, an address, a reading time. */
function normalizeDemo(detail: DemoDetail): CourseDetail {
  const taken = new Set<string>();
  const videos: CourseVideo[] = detail.videos.map((video) => {
    const kind: LessonKind = parseYouTubeId(video.youtubeId) ? "video" : "article";
    const base = /^\d+$/.test(headingSlug(video.title)) ? `lesson-${headingSlug(video.title)}` : headingSlug(video.title);
    let slug = base;
    for (let n = 2; taken.has(slug); n += 1) slug = `${base}-${n}`;
    taken.add(slug);
    return {
      id: video.id,
      slug,
      kind,
      youtubeId: kind === "video" ? video.youtubeId : null,
      title: video.title,
      description: video.description,
      order: video.order,
      durationSecs: video.durationSecs,
      notesMarkdown: video.notesMarkdown,
      section: video.section ?? null,
      readingMinutes: estimateReadingMinutes(video.notesMarkdown),
    };
  });
  return { ...detail, videos };
}

export const DEMO_COURSE_DETAILS: Record<string, CourseDetail> = Object.fromEntries(
  Object.entries(RAW_DEMO_COURSE_DETAILS).map(([slug, detail]) => [slug, normalizeDemo(detail)])
);
