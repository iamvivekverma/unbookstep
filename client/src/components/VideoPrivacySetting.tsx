"use client";

import { revokeVideoConsent, useVideoConsent } from "@/lib/video-consent";

/** Lets a person take back "always play YouTube lessons" on this device (shown on the Privacy page). */
export default function VideoPrivacySetting() {
  const consent = useVideoConsent();
  if (consent === "unknown") return null;
  return (
    <div className="mt-3 rounded-xl border border-line bg-surface-2 p-4 text-sm" role="status">
      {consent === "granted" ? (
        <>
          <p className="text-ink">YouTube lessons play without asking on this device, because you chose &ldquo;Always play videos&rdquo;.</p>
          <button type="button" className="button button-ghost mt-3 cursor-pointer" onClick={revokeVideoConsent}>
            Ask me before loading YouTube videos again
          </button>
        </>
      ) : (
        <p className="text-ink">This device will ask before it loads any YouTube video.</p>
      )}
    </div>
  );
}
