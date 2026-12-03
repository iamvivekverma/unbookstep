import { CourseModel } from "../models/Course.model.js";
import { LessonModel } from "../models/Lesson.model.js";
import { MentorModel } from "../models/Mentor.model.js";
import { logger } from "./logger.js";
import { DOCKER_HANDBOOK_LESSONS } from "./seed-handbook.js";
import { estimateReadingMinutes, lessonSlugFor, uniqueSlug } from "../utils/lesson-content.js";
import type { Types } from "mongoose";

/**
 * Everything below is SAMPLE data for local development: two fictional mentors, and courses whose
 * videos are well-known placeholder clips. Nothing here is a real person or a real course.
 * scripts/audit-sample-data.ts uses these lists to find leftovers in a live database.
 */
export const SAMPLE_MENTOR_SLUGS = ["arjun-nair", "sneha-patel"] as const;
export const PLACEHOLDER_YOUTUBE_IDS = ["dQw4w9WgXcQ", "jNQXAC9IVRw"] as const;

const FEATURED_MENTORS = [
  {
    name: "Vivek Verma",
    slug: "vivek-verma",
    title: "Lead Architect & Founder, Un BookStep",
    bio: "Full-stack engineer building scalable web architectures and real-time platforms. Focuses on deep fundamental understanding rather than copy-pasting code.",
    youtubeChannel: "@UnbookStep",
    youtubeUrl: "https://www.youtube.com/@UnbookStep",
    subscribers: "128K Subscribers",
    rating: 4.96,
    reviewsCount: 420,
    studentsCount: 18500,
    topics: ["Next.js 15", "React 19", "MERN Stack", "System Design", "DNS & Networks"],
    social: {
      youtube: "https://www.youtube.com/@UnbookStep",
      github: "https://github.com/vivekverma",
      twitter: "https://twitter.com/unbookstep",
      linkedin: "https://linkedin.com/in/vivekverma",
    },
    isFeatured: true,
    order: 1,
  },
  {
    name: "Arjun Nair",
    slug: "arjun-nair",
    title: "Cloud Infrastructure & DevOps Engineer",
    bio: "Senior Infrastructure Engineer teaching production Docker, Kubernetes, CI/CD pipelines, and AWS cloud architectures through realistic failure-scenario projects.",
    youtubeChannel: "@DevOpsWithArjun",
    youtubeUrl: "https://www.youtube.com",
    subscribers: "85K Subscribers",
    rating: 4.92,
    reviewsCount: 285,
    studentsCount: 9400,
    topics: ["Docker", "Kubernetes", "AWS", "CI/CD", "Linux Internals"],
    social: {
      youtube: "https://www.youtube.com",
      github: "https://github.com",
      twitter: "https://twitter.com",
      linkedin: "https://linkedin.com",
    },
    isFeatured: true,
    order: 2,
  },
  {
    name: "Sneha Patel",
    slug: "sneha-patel",
    title: "Backend Engineer & Distributed Systems Specialist",
    bio: "Ex-Fintech distributed systems engineer. Teaches high-throughput Node.js APIs, Redis caching layers, PostgreSQL indexing, and microservice communication patterns.",
    youtubeChannel: "@CodeCraftSneha",
    youtubeUrl: "https://www.youtube.com",
    subscribers: "110K Subscribers",
    rating: 4.94,
    reviewsCount: 310,
    studentsCount: 12200,
    topics: ["Node.js", "Express", "MongoDB", "Redis", "Kafka", "PostgreSQL"],
    social: {
      youtube: "https://www.youtube.com",
      github: "https://github.com",
      linkedin: "https://linkedin.com",
    },
    isFeatured: true,
    order: 3,
  },
];

type SeedLesson = {
  order: number;
  title: string;
  description: string;
  notesMarkdown: string;
  /** Only video lessons have one. A lesson without it is a written lesson. */
  youtubeId?: string;
  durationSecs?: number | null;
  /** The chapter it sits under in the outline. */
  section?: string;
};

const INITIAL_COURSES = [
  {
    slug: "mern-stack",
    title: "MERN Stack Architecture",
    tagline: "React 19, Next.js 15, Node.js and MongoDB — built project by project.",
    description: "A complete path through modern full-stack web engineering. We build the client with Next.js App Router, build a decoupled secure Express backend, and deploy with Redis and MongoDB.",
    playlistUrl: "https://www.youtube.com/@UnbookStep",
    startDate: new Date("2026-09-01"),
    language: "Hindi",
    order: 0,
    format: "both" as const,
    syllabusMarkdown: [
      "# MERN Stack — Complete Syllabus",
      "",
      "## Foundations",
      "- Welcome to the MERN Stack [v1]",
      "- React 19 core concepts [v2]",
      "",
      "## Full-stack integration",
      "- Secure Express API and MongoDB [v3]",
    ].join("\n"),
    lessons: [
      {
        youtubeId: "dQw4w9WgXcQ",
        title: "Video 1 — Welcome to the MERN Stack",
        description: "What MERN means, why a stack exists at all, library vs framework, and modern project setup.",
        order: 1,
        durationSecs: 1420,
        notesMarkdown: "## Before you start\n\nMake sure you're comfortable with HTML, CSS, JavaScript, and async/await.\n\n### Key Concepts\n- Decoupled client-server architecture\n- Stateless JWT authentication\n- Database session state with Redis",
      },
      {
        youtubeId: "jNQXAC9IVRw",
        title: "Video 2 — React 19 Core Concepts",
        description: "Understanding JSX, custom hooks, component lifecycle, and modern state management.",
        order: 2,
        durationSecs: 1850,
        notesMarkdown: "## Setup\n\n```bash\nnpm create vite@latest my-app -- --template react-ts\n```\n\n### State Hooks\nReact 19 introduces Actions and streamlined state updates.",
      },
      {
        youtubeId: "dQw4w9WgXcQ",
        title: "Video 3 — Secure Express API & MongoDB",
        description: "Setting up a hardened Express backend with rate-limiting, CORS, and Mongoose schemas.",
        order: 3,
        durationSecs: 2100,
        notesMarkdown: "## Hardened Backend\n\nUse Helmet, CORS with explicit origins, and Argon2 for password hashing.",
      },
    ],
  },
  {
    slug: "docker-kubernetes",
    title: "Production Docker & Kubernetes Handbook",
    tagline: "A written, no-fluff guide to shipping containers: from a small image to a cluster that updates without downtime.",
    description: "Six short written lessons on containerizing a service and running it on Kubernetes: multi-stage Dockerfiles, container networking, volumes, Deployments with rolling updates, Services and Ingress, and resource limits with autoscaling. Every lesson ends with a checklist you can verify on your own machine.",
    playlistUrl: null,
    startDate: new Date("2026-10-01"),
    language: "English",
    order: 1,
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
      "- Project: Ship your own service to a cluster",
    ].join("\n"),
    lessons: [...DOCKER_HANDBOOK_LESSONS] as SeedLesson[],
  },
  {
    slug: "system-design",
    title: "System Design & Distributed Caching",
    tagline: "Deep dive into Redis caching strategies, database sharding, and real-time message streams.",
    description: "Step-by-step video lessons examining how high-scale web systems handle millions of concurrent connections using Redis, Kafka, and read-replica database pools.",
    playlistUrl: "https://www.youtube.com",
    startDate: new Date("2026-10-15"),
    language: "English",
    order: 2,
    format: "video" as const,
    syllabusMarkdown: [
      "# System Design & Distributed Caching",
      "",
      "## Caching patterns",
      "- Cache-aside vs write-through [v1]",
      "- Cache invalidation and thundering herd [v2]",
      "",
      "## Scale and sharding",
      "- Database sharding and consistent hashing [v3]",
    ].join("\n"),
    lessons: [
      {
        youtubeId: "dQw4w9WgXcQ",
        title: "Video 1 — Cache-Aside vs Write-Through Strategies",
        description: "When to use Redis cache-aside, write-through, or write-behind, and how to handle cache stampedes.",
        order: 1,
        durationSecs: 1640,
        notesMarkdown: "## Cache Patterns\n\n- **Cache-Aside:** Application queries cache first; on miss, queries DB and populates cache.\n- **Write-Through:** Application writes to cache, which synchronously updates the DB.\n- **TTL jitter:** Add random jitter to TTL to prevent thundering herd problems.",
      },
      {
        youtubeId: "jNQXAC9IVRw",
        title: "Video 2 — Cache Invalidation & Event Invalidation",
        description: "Techniques for keeping distributed caches fresh without high latency.",
        order: 2,
        durationSecs: 1780,
        notesMarkdown: "## Cache Invalidation\n\n> There are only two hard things in Computer Science: cache invalidation and naming things. — Phil Karlton",
      },
      {
        youtubeId: "dQw4w9WgXcQ",
        title: "Video 3 — Database Sharding & Consistent Hashing",
        description: "Partitioning data across multiple database instances using virtual nodes and consistent hash rings.",
        order: 3,
        durationSecs: 2200,
        notesMarkdown: "## Consistent Hashing\n\nConsistent hashing minimizes key remapping when nodes are added or removed from a distributed cluster.",
      },
    ],
  },
  {
    slug: "dns",
    title: "DNS & Internet Networking",
    tagline: "How domain names actually turn into servers, end to end.",
    description: "A focused, practical path through the Domain Name System — what actually happens between typing a URL and a page loading. We cover the record types you'll really use, how resolution works step by step, and how to configure DNS correctly for a real domain.",
    playlistUrl: "https://www.youtube.com/@UnbookStep",
    startDate: new Date("2026-09-15"),
    language: "Hindi",
    order: 3,
    format: "both" as const,
    syllabusMarkdown: [
      "# DNS — Complete Syllabus",
      "",
      "## Resolution",
      "- What DNS actually does [v1]",
      "- Core record types: A, CNAME, MX [v2]",
    ].join("\n"),
    lessons: [
      {
        youtubeId: "dQw4w9WgXcQ",
        title: "Video 1 — What DNS Actually Does",
        description: "Why DNS exists, the journey from typing a URL to a page loading, and the vocabulary you need.",
        order: 1,
        durationSecs: 980,
        notesMarkdown: "## What DNS solves\n\nComputers address each other by IP, not by name.",
      },
      {
        youtubeId: "jNQXAC9IVRw",
        title: "Video 2 — A, CNAME, MX and the Records You'll Actually Use",
        description: "The handful of DNS record types that cover almost everything you'll ever configure, with real examples.",
        order: 2,
        durationSecs: 1250,
        notesMarkdown: "## Core record types\n\n- A record: maps to IPv4\n- CNAME: maps to another domain\n- MX: specifies mail exchange servers",
      },
    ],
  },
];

export async function seedDatabase(): Promise<void> {
  try {
    // Only ever fill a database that is completely empty. Otherwise the sample data would be mixed
    // into real content, and anything you deleted on purpose would quietly come back on restart.
    const [mentorCount, courseCount] = await Promise.all([MentorModel.countDocuments({}), CourseModel.countDocuments({})]);
    if (mentorCount > 0 || courseCount > 0) {
      logger.info({ mentors: mentorCount, courses: courseCount }, "[seed] Skipped: this database already has content, so nothing was added or restored.");
      return;
    }
    logger.warn("[seed] Empty database: adding SAMPLE mentors and courses with placeholder videos. Development only, never production.");

    // 1. Seed Mentors
    const mentorMap = new Map<string, { _id: Types.ObjectId; slug: string }>();
    for (const mentorData of FEATURED_MENTORS) {
      let mentor = await MentorModel.findOne({ slug: mentorData.slug });
      if (!mentor) {
        mentor = await MentorModel.create(mentorData);
        logger.info({ slug: mentor.slug }, "[seed] Created mentor");
      }
      mentorMap.set(mentor.slug, mentor);
    }

    const primaryMentor = mentorMap.get("vivek-verma");
    const arjunMentor = mentorMap.get("arjun-nair");
    const snehaMentor = mentorMap.get("sneha-patel");

    // 2. Seed Courses & Lessons
    for (const courseData of INITIAL_COURSES) {
      const { lessons, ...courseFields } = courseData;
      let courseMentorId = primaryMentor?._id || null;
      if (courseFields.slug === "docker-kubernetes") courseMentorId = arjunMentor?._id || courseMentorId;
      if (courseFields.slug === "system-design") courseMentorId = snehaMentor?._id || courseMentorId;

      let course = await CourseModel.findOne({ slug: courseFields.slug });
      if (!course) {
        course = await CourseModel.create({
          ...courseFields,
          mentorId: courseMentorId,
        });
        logger.info({ slug: course.slug }, "[seed] Created course");
      }

      // Seed Lessons. They go in directly (not through the studio rules), so each one is given what the
      // studio would have set: a kind, an address that is unique in the course, and a reading time.
      const takenSlugs: string[] = [];
      for (const lessonData of lessons as SeedLesson[]) {
        const existingLesson = await LessonModel.findOne({
          courseId: course._id,
          order: lessonData.order,
        });
        if (existingLesson) {
          if (existingLesson.slug) takenSlugs.push(existingLesson.slug);
          continue;
        }
        const slug = uniqueSlug(lessonSlugFor(lessonData.title, lessonData.order), takenSlugs);
        takenSlugs.push(slug);
        await LessonModel.create({
          ...lessonData,
          kind: lessonData.youtubeId ? "video" : "article",
          youtubeId: lessonData.youtubeId ?? null,
          durationSecs: lessonData.durationSecs ?? null,
          section: lessonData.section ?? null,
          slug,
          readingMinutes: estimateReadingMinutes(lessonData.notesMarkdown),
          isPublished: true,
          courseId: course._id,
        });
        logger.info({ course: course.slug, order: lessonData.order }, "[seed] Created lesson");
      }
    }
  } catch (error) {
    logger.error({ err: error }, "[seed] Database seeding encountered an error");
  }
}
