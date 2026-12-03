"use client";

import Link from "next/link";

export default function Error({ reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <div className="route-status">
      <span className="eyebrow">Something went wrong</span>
      <h1>Let&rsquo;s get you back on track.</h1>
      <p>The page hit an unexpected error. Nothing was posted or changed automatically.</p>
      <div className="route-status-actions">
        <button className="button button-primary" type="button" onClick={() => reset()}>Try again</button>
        <Link className="button button-ghost" href="/">Go home</Link>
      </div>
    </div>
  );
}
