"use client";

import { useEffect, useState } from "react";
import apiClient from "@/api/client";

export type AuthProviders = { google: boolean; apple: boolean };

const NONE: AuthProviders = { google: false, apple: false };

let cached: AuthProviders | null = null;
let pending: Promise<AuthProviders> | null = null;

/**
 * Asks the server which social sign-in options are really configured.
 *
 * Only a real answer is remembered. If the request fails (server restarting, a bad moment on the
 * network) we show email sign-in for now but ask again next time, instead of hiding Google until
 * the whole page is reloaded.
 */
export function fetchAuthProviders(): Promise<AuthProviders> {
  if (cached) return Promise.resolve(cached);
  pending ??= apiClient
    .request<AuthProviders>("/auth/providers")
    .then((value) => (cached = { google: Boolean(value.google), apple: Boolean(value.apple) }))
    .catch(() => NONE)
    .finally(() => {
      pending = null;
    });
  return pending;
}

/** null while loading, then which providers can be offered. */
export function useAuthProviders(): AuthProviders | null {
  const [providers, setProviders] = useState<AuthProviders | null>(cached);

  useEffect(() => {
    if (cached) return;
    let live = true;
    void fetchAuthProviders().then((value) => {
      if (live) setProviders(value);
    });
    return () => {
      live = false;
    };
  }, []);

  return providers;
}
