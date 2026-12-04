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
 * Runtime-agnostic admin verification against the backend `/auth/me` and `/auth/admin-gate`
 * endpoints. Used by both Edge middleware (for genuine HTTP 404 status) and RSC guards.
 *
 * Never trusts client-forgeable cookies like `ub_session=1` and always fails closed.
 */
export async function checkAdminWithToken(
  accessToken: string | undefined,
  adminGateToken?: string | undefined,
  fetchImpl: typeof fetch = fetch
): Promise<AdminGateCheck> {
  const token = accessToken?.trim();
  const gateToken = adminGateToken?.trim();
  if (!token && !gateToken) {
    return { state: "denied" };
  }

  const base = resolveServerApiBase();
  const signal = typeof AbortSignal.timeout === "function" ? AbortSignal.timeout(3000) : undefined;

  try {
    if (token) {
      const response = await fetchImpl(`${base}/auth/me`, {
        headers: { Authorization: `Bearer ${token}` },
        cache: "no-store",
        signal,
      });

      if (response.ok) {
        const payload = (await response.json()) as {
          ok?: boolean;
          data?: { user?: { email?: string; role?: string; isAdmin?: boolean } };
        };
        const user = payload.ok ? payload.data?.user : undefined;
        if (user && user.role === "admin" && user.isAdmin !== false && user.email) {
          return { state: "authorized", email: user.email };
        }
        return { state: "denied" };
      }

      if (response.status !== 401 || !gateToken) {
        return { state: "denied" };
      }
    }

    if (!gateToken) {
      return { state: "denied" };
    }

    const gateRes = await fetchImpl(`${base}/auth/admin-gate`, {
      headers: { Cookie: `ub_admin_gate=${gateToken}` },
      cache: "no-store",
      signal,
    });
    if (!gateRes.ok) {
      return { state: "denied" };
    }
    const gatePayload = (await gateRes.json()) as { ok?: boolean; data?: { canRefresh?: boolean } };
    return gatePayload.ok && gatePayload.data?.canRefresh === true
      ? { state: "needs_refresh" }
      : { state: "denied" };
  } catch {
    return { state: "denied" };
  }
}
