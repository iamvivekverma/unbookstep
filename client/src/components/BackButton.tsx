"use client";

import { useRouter } from "next/navigation";
import { ArrowLeft } from "lucide-react";

type BackButtonProps = {
  fallbackHref?: string;
  label?: string;
  className?: string;
};

function canStepBackInApp(): boolean {
  if (typeof window === "undefined") return false;
  if (window.history.length <= 1) return false;
  if (document.referrer) {
    try {
      if (new URL(document.referrer).origin !== window.location.origin) {
        return false;
      }
    } catch {
      return false;
    }
  }
  return true;
}

/** In-page back button that mirrors browser back cleanly and falls back to the courses catalog when opened directly. */
export default function BackButton({
  fallbackHref = "/courses",
  label = "Back",
  className = "cv-back",
}: BackButtonProps) {
  const router = useRouter();

  function handleBack() {
    if (canStepBackInApp()) {
      router.back();
      return;
    }
    router.push(fallbackHref);
  }

  return (
    <button
      type="button"
      className={className}
      onClick={handleBack}
      aria-label={`Go back to previous page`}
    >
      <ArrowLeft size={15} className="back-btn-icon" aria-hidden="true" />
      <span>{label}</span>
    </button>
  );
}
