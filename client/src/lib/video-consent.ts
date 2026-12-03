import { useSyncExternalStore } from "react";

/**
 * Whether this device has said "yes, play YouTube lessons".
 *
 * Course videos are hosted by YouTube, and playing one sends the viewer's device information to
 * YouTube (see the Privacy Policy). So we ask before loading the player. The choice is remembered
 * on this device, so the question is asked once, not on every lesson.
 *
 * The key does NOT start with "unbookstep:" on purpose: signing out wipes those keys, but this is
 * a choice about this device, not about the account.
 */
export const VIDEO_CONSENT_KEY = "ub-consent:youtube";

export type VideoConsent = "unknown" | "granted" | "unset";

// Holds the choice for this tab when the browser refuses to store anything (private mode).
let remembered = false;
const listeners = new Set<() => void>();
const notify = () => listeners.forEach((listener) => listener());

export function readVideoConsent(): "granted" | "unset" {
  if (remembered) return "granted";
  try {
    return window.localStorage.getItem(VIDEO_CONSENT_KEY) === "granted" ? "granted" : "unset";
  } catch {
    return "unset";
  }
}

export function grantVideoConsent(): void {
  remembered = true;
  try {
    window.localStorage.setItem(VIDEO_CONSENT_KEY, "granted");
  } catch {
    /* kept in memory for this tab */
  }
  notify();
}

export function revokeVideoConsent(): void {
  remembered = false;
  try {
    window.localStorage.removeItem(VIDEO_CONSENT_KEY);
  } catch {
    /* nothing stored */
  }
  notify();
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  // Other tabs of this site: choosing in one applies to all of them.
  const onStorage = (event: StorageEvent) => {
    if (event.key === VIDEO_CONSENT_KEY || event.key === null) listener();
  };
  window.addEventListener("storage", onStorage);
  return () => {
    listeners.delete(listener);
    window.removeEventListener("storage", onStorage);
  };
}

/** "unknown" while the page is still loading in the browser, then "granted" or "unset". */
export function useVideoConsent(): VideoConsent {
  return useSyncExternalStore(subscribe, readVideoConsent, () => "unknown" as const);
}
