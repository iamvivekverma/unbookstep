import type { CourseOption, Outgoing } from "./types";

export type TaskId = "deck" | "plan" | "course" | "roadmap" | "notes";

export const TASKS: Array<{ id: TaskId; label: string; blurb: string }> = [
  { id: "deck", label: "Scene deck", blurb: "Slides and a word-for-word script for one lecture, ready to record." },
  { id: "plan", label: "Lecture plan", blurb: "Hook, sections, timestamps and YouTube details for one video." },
  { id: "course", label: "Course", blurb: "A full syllabus with modules, topics and a lecture list." },
  { id: "roadmap", label: "Roadmap", blurb: "A month-by-month learning path toward a goal." },
  { id: "notes", label: "Study notes", blurb: "Clear notes your students can read after the lecture." },
];

export type Audience = "beginner" | "intermediate" | "advanced";
export type Voice = "english" | "hinglish";

export interface BriefState {
  courseId: string;
  videoId: string; // "" = none chosen, "new" = a lecture not in the course yet
  topic: string;
  audience: Audience;
  minutes: number;
  voice: Voice;
  liveCoding: boolean;
  mustCover: string;
  // course
  subject: string;
  weeks: number;
  perWeek: number;
  project: string;
  // roadmap
  goal: string;
  months: number;
  hours: number;
  level: string;
  // notes
  depth: "revision" | "full";
  practice: boolean;
}

export const DEFAULT_BRIEF: BriefState = {
  courseId: "",
  videoId: "",
  topic: "",
  audience: "beginner",
  minutes: 15,
  voice: "english",
  liveCoding: true,
  mustCover: "",
  subject: "",
  weeks: 8,
  perWeek: 3,
  project: "",
  goal: "",
  months: 6,
  hours: 10,
  level: "Complete beginner",
  depth: "full",
  practice: true,
};

/** Mirrors the server, so the form can say how big the result will be before you ask. */
export function sceneCountFor(minutes: number, liveCoding: boolean): number {
  const perScene = liveCoding ? 2.0 : 1.7;
  return Math.min(14, Math.max(6, Math.round(minutes / perScene)));
}

/** A rough, honest estimate of how long a deck takes to write. */
export function deckWaitText(minutes: number, liveCoding: boolean): string {
  const scenes = sceneCountFor(minutes, liveCoding);
  const calls = 1 + Math.ceil(scenes / 3);
  const lo = Math.max(1, Math.round((calls * 12) / 60));
  const hi = Math.max(2, Math.round((calls * 40) / 60));
  return lo === hi ? `about ${lo} min` : `${lo} to ${hi} min`;
}

export function isReady(task: TaskId, b: BriefState): boolean {
  switch (task) {
    case "deck":
    case "plan":
    case "notes":
      return b.topic.trim().length >= 3;
    case "course":
      return b.subject.trim().length >= 3;
    case "roadmap":
      return b.goal.trim().length >= 3;
  }
}

const lines = (s: string) =>
  s
    .split("\n")
    .map((l) => l.trim())
    .filter(Boolean);

export function compile(task: TaskId, b: BriefState, courses: CourseOption[]): Outgoing {
  const course = courses.find((c) => c.id === b.courseId);
  const video = course?.videos.find((v) => v.id === b.videoId);
  const where = course ? ` for the ${course.title} course` : "";
  const context = course ? { courseId: course.id, videoId: video?.id } : undefined;
  const topic = b.topic.trim();

  switch (task) {
    case "deck": {
      const bits = [
        `${b.minutes} min`,
        b.audience,
        b.voice === "hinglish" ? "Hinglish" : null,
        b.liveCoding ? null : "slides only",
      ].filter(Boolean);
      return {
        message: `Scene deck: ${topic}${course ? ` (${course.title})` : ""}, ${bits.join(", ")}`,
        intent: {
          type: "scene-deck",
          brief: {
            topic,
            courseId: course?.id,
            videoId: video?.id,
            courseTitle: course?.title,
            videoTitle: video?.title,
            videoNumber: video?.order,
            audience: b.audience,
            minutes: b.minutes,
            voice: b.voice,
            liveCoding: b.liveCoding,
            mustCover: lines(b.mustCover).join("\n"),
          },
        },
        context,
      };
    }
    case "plan": {
      const cover = lines(b.mustCover);
      return {
        message:
          `Plan the lecture "${topic}"${where}. The audience is ${b.audience}, and it should run about ${b.minutes} minutes. ` +
          `${b.liveCoding ? "It includes live coding." : "It is slides only, with no live coding."}` +
          (cover.length ? `\n\nIt must cover:\n${cover.map((c) => `- ${c}`).join("\n")}` : "") +
          `\n\nSave it as a lecture plan draft.`,
        context,
      };
    }
    case "course": {
      const total = b.weeks * b.perWeek;
      return {
        message:
          `Create a course on ${b.subject.trim()} for ${b.audience} learners. It runs ${b.weeks} weeks with ${b.perWeek} lectures a week, so about ${total} lectures. ` +
          `Teach in ${b.voice === "hinglish" ? "Hinglish" : "English"}.` +
          (b.project.trim() ? ` It should end with this project: ${b.project.trim()}.` : "") +
          `\n\nBuild the full syllabus with modules, topics and a lecture list, and save it as a course draft.`,
      };
    }
    case "roadmap":
      return {
        message:
          `Plan a ${b.months}-month roadmap to become ${b.goal.trim()}. I'm ${b.level.toLowerCase()} and can put in ${b.hours} hours a week. ` +
          `Break it down month by month into modules and topics, with one project each month.\n\nSave it as a course draft so I can review it.`,
      };
    case "notes":
      return {
        message:
          `Write ${b.depth === "full" ? "full study notes" : "a one-page revision sheet"} on "${topic}"${where}. The readers are ${b.audience} learners.` +
          (b.practice ? " Finish with five practice questions." : "") +
          `\n\nSave them as a notes draft.`,
        context,
      };
  }
}
