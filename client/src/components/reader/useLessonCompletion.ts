"use client";

import { useEffect, useRef, useState } from "react";
import apiClient from "@/api/client";
import { useSession } from "@/features/auth/AuthProvider";
import type { Completed } from "@/lib/reader/outline";

export type ProgressState = "signed-out" | "loading" | "ready";

/**
 * Which lessons of a course the signed-in student has finished.
 *   "signed-out": nobody is signed in, so nothing is tracked
 *   "loading":    waiting for the session or the answer
 *   "ready":      `completed` is the student's real progress
 * If the progress cannot be loaded, `onLoadError` is called and the page behaves as signed-out.
 */
export function useLessonCompletion(courseId: string, onLoadError?: () => void) {
  const { status } = useSession();
  const [completed, setCompleted] = useState<Completed>({});
  const [state, setState] = useState<ProgressState>("loading");
  const onError = useRef(onLoadError);
  onError.current = onLoadError;

  useEffect(() => {
    if (status === "loading") {
      setState("loading");
      return;
    }
    if (status !== "authenticated") {
      setState("signed-out");
      setCompleted({});
      return;
    }
    let cancelled = false;
    setState("loading");
    apiClient
      .request<{ lessons?: Completed }>(`/learning/courses/${encodeURIComponent(courseId)}/progress`)
      .then((data) => {
        if (cancelled) return;
        setCompleted(data?.lessons ?? {});
        setState("ready");
      })
      .catch(() => {
        if (cancelled) return;
        setCompleted({});
        setState("signed-out");
        onError.current?.();
      });
    return () => {
      cancelled = true;
    };
  }, [status, courseId]);

  return { completed, setCompleted, state, status };
}
