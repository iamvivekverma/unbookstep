import apiClient from "@/api/client";

export type ResumeItem = {
  slug: string;
  courseTitle: string;
  lessonId: string;
  lessonTitle: string;
  lessonOrder: number;
  completed: number;
  total: number;
  percent: number;
  href: string;
};

export const RESUME_CACHE_KEY = "unbookstep:resume:v1";

let inflight: Promise<ResumeItem[]> | null = null;
let startedAt = 0;

/**
 * Where the signed-in person is in every course they started. Several components on one page ask
 * for this (the continue banner and the course list), so concurrent calls share one request.
 */
export function fetchResume(): Promise<ResumeItem[]> {
  if (inflight && Date.now() - startedAt < 4000) return inflight;
  startedAt = Date.now();
  inflight = apiClient
    .request<{ items: ResumeItem[] }>("/learning/resume")
    .then((data) => (Array.isArray(data.items) ? data.items : []))
    .catch((error) => {
      inflight = null;
      throw error;
    });
  return inflight;
}

/** The last answer this browser saw for this person, so the page can paint progress immediately. */
export function readResumeCache(userId: string): ResumeItem[] | null {
  try {
    const parsed = JSON.parse(localStorage.getItem(RESUME_CACHE_KEY) || "null");
    return parsed && Array.isArray(parsed.items) && parsed.userId === userId ? parsed.items : null;
  } catch {
    return null;
  }
}

export function writeResumeCache(userId: string, items: ResumeItem[]) {
  try {
    localStorage.setItem(RESUME_CACHE_KEY, JSON.stringify({ userId, items }));
  } catch {
    // Storage can be unavailable (private mode); progress still works, it just paints a moment later.
  }
}
