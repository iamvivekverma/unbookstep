"use client";

import dynamic from "next/dynamic";
import Link from "next/link";
import { useSession } from "@/features/auth/AuthProvider";

const LazyMentorStudio = dynamic(() => import("./studio/CourseStudio"), {
  ssr: false,
  loading: () => (
    <div className="route-status" role="status" aria-live="polite">
      <p>Loading Mentor Studio&hellip;</p>
    </div>
  ),
});

export default function MentorGate() {
  const { data, status } = useSession();

  if (status === "loading") {
    return (
      <div className="route-status" role="status" aria-live="polite">
        <p>Checking session&hellip;</p>
      </div>
    );
  }

  if (status === "unauthenticated" || !data?.user) {
    return (
      <div className="route-status">
        <span className="eyebrow">Mentor Studio</span>
        <h1>Sign in to open Mentor Studio.</h1>
        <p>Use the approved email address from your mentor application.</p>
        <Link className="button button-primary" href="/auth/sign-in?returnTo=%2Fmentor%2Fstudio">
          Sign in
        </Link>
      </div>
    );
  }

  const canTeach = data.user.role === "mentor" || data.user.role === "admin";
  if (!canTeach) {
    return (
      <div className="route-status">
        <span className="eyebrow">Mentor Studio</span>
        <h1>Mentor access required.</h1>
        <p>Your account is currently registered as a student. Apply as a technical mentor to unlock course authoring.</p>
        <div className="flex flex-wrap justify-center gap-3">
          <Link className="button button-primary" href="/mentor/apply">
            Apply as a Mentor
          </Link>
          <Link className="button button-ghost" href="/courses">
            Explore courses
          </Link>
        </div>
      </div>
    );
  }

  return <LazyMentorStudio mode="mentor" userEmail={data.user.email} />;
}
