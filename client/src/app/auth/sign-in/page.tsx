"use client";

import { useSearchParams, useRouter } from "next/navigation";
import AuthPanel, { type AuthNotice } from "@/components/auth/AuthPanel";
import { safeReturnTo } from "@/lib/safe-redirect";

/**
 * The full-page version of sign in / create account. It shows the same panel as the navbar dialog,
 * so the two can never disagree.
 */
export default function SignInPage() {
  const search = useSearchParams();
  const router = useRouter();
  const returnTo = safeReturnTo(search.get("returnTo") ?? search.get("next"));
  const oauthError = search.get("error");

  const initialNotice: AuthNotice | null =
    oauthError === "oauth_cancelled"
      ? { tone: "info", text: "Sign in was cancelled. You can try again or use your email and password." }
      : oauthError === "oauth_failed"
        ? { tone: "error", text: "Google sign-in could not be completed. Please sign in with your email and password." }
        : null;

  return (
    <div className="inner-page mx-auto flex min-h-[calc(100vh-180px)] max-w-lg items-center px-4 pb-16 pt-24 sm:pt-28">
      <section className="w-full rounded-3xl border border-line bg-surface p-6 shadow-sm sm:p-8">
        <AuthPanel
          variant="page"
          returnTo={returnTo}
          initialMode={search.get("mode") === "register" ? "register" : "sign-in"}
          initialNotice={initialNotice}
          onAuthenticated={() => router.replace(returnTo)}
        />
      </section>
    </div>
  );
}
