"use client";

import { QueryClient, QueryClientProvider, useQuery, useQueryClient } from "@tanstack/react-query";
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import apiClient, { ApiClientError } from "@/api/client";
import { safeReturnTo } from "@/lib/safe-redirect";
import { fetchAuthProviders } from "./useAuthProviders";

function hasSessionHint(): boolean {
  return typeof document !== "undefined" && document.cookie.split("; ").some((c) => c.startsWith("ub_session="));
}

export type AuthUser = { id: string; name: string; email: string; role: "student" | "mentor" | "admin"; permissions: string[]; avatarUrl: string | null; image: string | null; emailVerified: boolean; status: string };
export type Session = { user: AuthUser } | null;
type AuthContextValue = { data: Session; status: "loading" | "authenticated" | "unauthenticated"; refetch: () => Promise<unknown> };
const AuthContext = createContext<AuthContextValue | null>(null);

function AuthState({ children }: { children: ReactNode }) {
  const query = useQuery({
    queryKey: ["auth", "me"],
    queryFn: async () => {
      type SessionPayload = { user: Omit<AuthUser, "image"> | null };
      let res = await apiClient.request<SessionPayload>("/auth/session");
      // The access cookie lives 15 minutes, the refresh cookie days. If the server sees no
      // access cookie but the browser still holds the session hint, renew once and ask again
      // so a returning student is not shown as signed out.
      if (!res.user && hasSessionHint() && (await apiClient.refreshSession())) {
        res = await apiClient.request<SessionPayload>("/auth/session");
      }
      if (!res.user) return null;
      return { ...res.user, image: res.user.avatarUrl };
    },
    retry: false,
    staleTime: 60_000,
    refetchOnWindowFocus: true,
  });
  const qc = useQueryClient();
  useEffect(() => {
    const handleStorage = (e: StorageEvent) => {
      if (e.key === "unbookstep:logout") {
        qc.invalidateQueries({ queryKey: ["auth", "me"] });
      }
    };
    window.addEventListener("storage", handleStorage);
    return () => window.removeEventListener("storage", handleStorage);
  }, [qc]);

  const value = useMemo<AuthContextValue>(() => ({
    data: query.data ? { user: query.data } : null,
    status: query.isPending ? "loading" : query.data ? "authenticated" : "unauthenticated",
    refetch: query.refetch,
  }), [query.data, query.isPending, query.refetch]);
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export default function SessionProvider({ children }: { children: ReactNode }) {
  const [client] = useState(() => new QueryClient({ defaultOptions: { queries: { retry: 1, refetchOnWindowFocus: true } } }));
  return <QueryClientProvider client={client}><AuthState>{children}</AuthState></QueryClientProvider>;
}

export function useSession(): AuthContextValue {
  const value = useContext(AuthContext);
  if (!value) throw new Error("useSession must be used inside SessionProvider.");
  return value;
}

export function useRefreshSession() {
  const qc = useQueryClient();
  return useCallback(async () => {
    await qc.invalidateQueries({ queryKey: ["auth", "me"] });
  }, [qc]);
}

// The sign-in dialog registers itself here (see SignInModalHost), so every "sign in" button in
// the app opens the same popup instead of navigating to a separate page.
let signInDialogOpener: (() => void) | null = null;
export function registerSignInDialog(open: (() => void) | null) {
  signInDialogOpener = open;
}

export function signIn(provider?: string, options?: { callbackUrl?: string }) {
  if (typeof window === "undefined") return;
  const currentPath = `${window.location.pathname}${window.location.search}`;
  const callbackUrl = safeReturnTo(options?.callbackUrl || currentPath);
  // Prefer the popup. The full page is only a fallback for when no dialog host is mounted.
  const openSignInPage = () => {
    if (signInDialogOpener) return signInDialogOpener();
    window.location.assign(`/auth/sign-in?returnTo=${encodeURIComponent(callbackUrl)}`);
  };
  if (provider === "google" || provider === "apple") {
    // Only jump to the provider if the server really has it set up. Otherwise the person would
    // land on a raw error response instead of a page where they can sign in another way.
    void fetchAuthProviders().then((available) => {
      if (!available[provider]) return openSignInPage();
      try {
        sessionStorage.setItem("unbookstep-auth-return-to", callbackUrl);
      } catch {
        /* private mode: the server falls back to the default landing page */
      }
      window.location.assign(`${apiClient.baseUrl}/auth/oauth/${provider}`);
    });
    return;
  }
  openSignInPage();
}

export function clearLocalAccountState() {
  if (typeof window === "undefined") return;
  for (let i = localStorage.length - 1; i >= 0; i--) {
    const key = localStorage.key(i);
    if (key?.startsWith("unbookstep:")) {
      localStorage.removeItem(key);
    }
  }
  try {
    localStorage.setItem("unbookstep:logout", String(Date.now()));
  } catch {}
}

export async function signOut(options?: { callbackUrl?: string }) {
  await apiClient.request("/auth/logout", { method: "POST" }).catch((error) => {
    if (!(error instanceof ApiClientError) || error.status !== 401) throw error;
  });
  if (typeof window !== "undefined") {
    clearLocalAccountState();
    window.location.assign(options?.callbackUrl || "/");
  }
}
