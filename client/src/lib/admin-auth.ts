import type { Metadata } from "next";
import { cookies } from "next/headers";
import { notFound } from "next/navigation";
import { cache } from "react";
import { checkAdminWithToken, type AdminGateCheck } from "@/lib/admin-check";

export type { AdminGateCheck };

/**
 * Verifies administrator access on the server before any admin UI, metadata, or bundle is served.
 * Cached per request so `generateMetadata` and the page component share one backend lookup.
 * Unauthenticated or non-admin visitors receive a 404 (not an "Admin access required" page).
 */
export const verifyAdminServer = cache(async (): Promise<AdminGateCheck> => {
  const cookieStore = await cookies();
  const accessToken = cookieStore.get("accessToken")?.value;
  const hasSessionHint = cookieStore.get("ub_session")?.value === "1";
  return checkAdminWithToken(accessToken, hasSessionHint);
});

/** Prevents unauthorized visitors from seeing admin page titles or robots metadata before 404 triggers. */
export async function adminMetadata(title: string): Promise<Metadata> {
  const gate = await verifyAdminServer();
  if (gate.state === "denied") notFound();
  return {
    title,
    robots: { index: false, follow: false, nocache: true },
  };
}
