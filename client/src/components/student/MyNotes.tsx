"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import apiClient, { ApiClientError } from "@/api/client";

/**
 * A student's own notes for a lesson. Saves as they type, and is private to them.
 *
 * Other parts of the page (the assistant's "Save to my notes") can add to the
 * notes while this editor is open. They call flushNotes() first, so a half-typed
 * edit is saved before the addition lands and nothing is overwritten.
 */
const flushers = new Set<() => Promise<void>>();
export async function flushNotes() {
  await Promise.all([...flushers].map((f) => f()));
}
export const NOTES_UPDATED = "unbook:notes-updated";

interface MyNotesProps {
  videoId: string;
  signedIn: boolean;
  loadingSession: boolean;
  onSignIn: () => void;
}

type Save = "idle" | "dirty" | "saving" | "saved" | "error";

export default function MyNotes({ videoId, signedIn, loadingSession, onSignIn }: MyNotesProps) {
  const [body, setBody] = useState("");
  const [max, setMax] = useState(20000);
  const [loaded, setLoaded] = useState(false);
  const [save, setSave] = useState<Save>("idle");
  const [error, setError] = useState("");

  const bodyRef = useRef("");
  const dirty = useRef(false);
  const timer = useRef<number | null>(null);
  const video = useRef(videoId);
  video.current = videoId;

  const persist = useCallback(async () => {
    if (!dirty.current) return;
    if (timer.current) window.clearTimeout(timer.current);
    const text = bodyRef.current;
    const id = video.current;
    dirty.current = false;
    setSave("saving");
    try {
      await apiClient.request("/assistant/notes", {
        method: "PUT",
        body: JSON.stringify({ lessonId: id, body: text }),
      });
      setSave(dirty.current ? "dirty" : "saved");
      setError("");
    } catch (err: any) {
      dirty.current = true;
      setSave("error");
      setError(err instanceof ApiClientError ? err.message : "Could not save.");
    }
  }, []);

  const load = useCallback(async () => {
    try {
      const data = await apiClient.request<{ body: string; maxChars: number }>(`/assistant/notes?lessonId=${encodeURIComponent(videoId)}`);
      bodyRef.current = data.body ?? "";
      setBody(bodyRef.current);
      setMax(data.maxChars ?? 20000);
      dirty.current = false;
      setSave(data.body ? "saved" : "idle");
      setLoaded(true);
    } catch {
      setLoaded(true);
      setError("Your notes could not be loaded.");
    }
  }, [videoId]);

  useEffect(() => {
    if (!signedIn) return;
    setLoaded(false);
    setError("");
    load();
    const onUpdated = (e: Event) => {
      const detail = (e as CustomEvent<{ videoId: string }>).detail;
      if (!detail || detail.videoId === video.current) load();
    };
    window.addEventListener(NOTES_UPDATED, onUpdated);
    flushers.add(persist);
    return () => {
      window.removeEventListener(NOTES_UPDATED, onUpdated);
      flushers.delete(persist);
      persist(); // switching lesson or tab saves what was typed
    };
  }, [signedIn, videoId, load, persist]);

  function edit(value: string) {
    bodyRef.current = value;
    setBody(value);
    dirty.current = true;
    setSave("dirty");
    if (timer.current) window.clearTimeout(timer.current);
    timer.current = window.setTimeout(persist, 900);
  }

  if (loadingSession) return <p className="notes-loading">Loading</p>;

  if (!signedIn) {
    return (
      <div className="mynotes-gate">
        <h3>Your own notes, saved for you</h3>
        <p>Write down what you want to remember from each lesson. Sign in and they are saved automatically, and only you can see them.</p>
        <button type="button" className="sa-btn sa-btn-primary sa-btn-lg" onClick={onSignIn}>
          Sign in to continue
        </button>
      </div>
    );
  }

  const status =
    save === "saving" ? "Saving" : save === "saved" ? "Saved" : save === "dirty" ? "Unsaved changes" : save === "error" ? error || "Could not save" : "Saved automatically";

  return (
    <div className="mynotes">
      <textarea
        value={body}
        onChange={(e) => edit(e.target.value)}
        disabled={!loaded}
        maxLength={max}
        placeholder="Write anything you want to remember from this lesson. Use the Study Assistant's “Save to my notes” to keep an explanation here."
        aria-label="My notes for this lesson"
      />
      <div className="mynotes-foot">
        <span className={save === "error" ? "is-error" : ""} role="status">{status}</span>
        <span>{body.length.toLocaleString()} / {max.toLocaleString()}</span>
      </div>
    </div>
  );
}
