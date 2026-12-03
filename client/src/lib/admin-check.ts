export type AdminGateCheck =
  | { state: "authorized"; email: string }
  | { state: "needs_refresh" }
  | { state: "denied" };

export function resolveServerApiBase(): string {
  const internal = process.env.API_INTERNAL_URL?.trim();
  if (internal) return internal.replace(/\/$/, "");
  if (process.env.NODE_ENV !== "production") return "http://localhost:5001/api/v1";
  const publicUrl = process.env.NEXT_PUBLIC_API_URL?.trim();
  if (publicUrl) return publicUrl.replace(/\/$/, "");
  return "http://localhost:5001/api/v1";
}

/**
 * Runtime-agnostic admin verification against the backend `/auth/me` endpoint.
 * Used by both Edge middleware (for genuine HTTP 404 status) and RSC guards.
 */
export async function checkAdminWithToken(
  accessToken: string | undefined,
  hasSessionHint: boolean
): Promise<AdminGateCheck> {
  const token = accessToken?.trim();
  if (!token && !hasSessionHint) {
    return { state: "denied" };
  }
  if (!token) {
    return { state: "needs_refresh" };
  }

  try {
    const response = await fetch(`${resolveServerApiBase()}/auth/me`, {
      headers: { Authorization: `Bearer ${token}` },
      cache: "no-store",
      signal: typeof AbortSignal.timeout === "function" ? AbortSignal.timeout(3000) : undefined,
    });

    if (response.status === 401 && hasSessionHint) {
      return { state: "needs_refresh" };
    }
    if (!response.ok) {
      return { state: "denied" };
    }

    const payload = (await response.json()) as {
      ok?: boolean;
      data?: { user?: { email?: string; role?: string; isAdmin?: boolean } };
    };
    const user = payload.ok ? payload.data?.user : undefined;
    if (user && user.role === "admin" && user.isAdmin !== false && user.email) {
      return { state: "authorized", email: user.email };
    }
    return { state: "denied" };
  } catch {
    return hasSessionHint ? { state: "needs_refresh" } : { state: "denied" };
  }
}
