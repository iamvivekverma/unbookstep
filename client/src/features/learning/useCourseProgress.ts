"use client";

import { useEffect, useState } from "react";
import { useSession } from "@/features/auth/AuthProvider";
import { fetchResume, readResumeCache, writeResumeCache, type ResumeItem } from "@/lib/resume";

export type CourseProgress = { completed: number; total: number };

const toMap = (items: ResumeItem[]) => Object.fromEntries(items.map((item) => [item.slug, { completed: item.completed, total: item.total }]));

/** How far the signed-in person is in each course they started, keyed by course slug. Empty when signed out. */
export function useCourseProgress(): Record<string, CourseProgress> {
  const { data: session, status } = useSession();
  const user = session?.user as { id?: string; email?: string | null } | undefined;
  const userId = user?.id ?? user?.email ?? null;
  const [progress, setProgress] = useState<Record<string, CourseProgress>>({});

  useEffect(() => {
    if (status !== "authenticated" || !userId) {
      if (status === "unauthenticated") setProgress({});
      return;
    }
    const cached = readResumeCache(userId);
    if (cached) setProgress(toMap(cached));

    let cancelled = false;
    fetchResume()
      .then((items) => {
        if (cancelled) return;
        setProgress(toMap(items));
        writeResumeCache(userId, items);
      })
      .catch(() => undefined); // Keep whatever was painted from the cache.
    return () => {
      cancelled = true;
    };
  }, [status, userId]);

  return progress;
}
