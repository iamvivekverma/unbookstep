"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import apiClient from "@/api/client";
import { useRefreshSession } from "@/features/auth/AuthProvider";
import { safeReturnTo } from "@/lib/safe-redirect";

export default function AuthCompletePage() {
  const router = useRouter();
  const refreshSession = useRefreshSession();
  const executedRef = useRef(false);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    if (executedRef.current) return;
    executedRef.current = true;

    const rawReturnTo = sessionStorage.getItem("unbookstep-auth-return-to");
    sessionStorage.removeItem("unbookstep-auth-return-to");
    const target = safeReturnTo(rawReturnTo);

    void (async () => {
      try {
        // Confirm the browser really received the session cookies before leaving this page.
        const { user } = await apiClient.request<{ user: unknown }>("/auth/session");
        if (!user) {
          setFailed(true);
          return;
        }
        await refreshSession();
        router.replace(target);
      } catch {
        setFailed(true);
      }
    })();
  }, [router, refreshSession]);

  if (failed) {
    return (
      <div className="route-status">
        <h1>We could not finish signing you in.</h1>
        <p>Your browser may be blocking cookies for this site. Please try again, or sign in with your email and password.</p>
        <Link className="button button-primary" href="/auth/sign-in">
          Back to sign in
        </Link>
      </div>
    );
  }

  return (
    <div className="route-status">
      <span className="eyebrow">Signing you in</span>
      <h1>Almost there.</h1>
      <p>We are securely finishing your sign-in.</p>
    </div>
  );
}
