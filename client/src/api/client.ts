const API_BASE_URL = (process.env.NEXT_PUBLIC_API_URL || "http://localhost:5001/api/v1").replace(/\/$/, "");

export type ApiFailure = { code: string; message: string; fields?: Array<{ path: string; message: string }>; retryAfterSeconds?: number };
type ApiEnvelope<T> = { ok: true; data: T } | { ok: false; error: ApiFailure };

export class ApiClientError extends Error {
  constructor(public readonly status: number, public readonly detail: ApiFailure) {
    super(detail.message);
  }
}

function readCookie(name: string): string | null {
  if (typeof document === "undefined") return null;
  const prefix = `${name}=`;
  return document.cookie.split("; ").find((item) => item.startsWith(prefix))?.slice(prefix.length) ?? null;
}

function combineSignals(a?: AbortSignal | null, b?: AbortSignal | null): AbortSignal | undefined {
  if (!a) return b ?? undefined;
  if (!b) return a ?? undefined;
  const ctrl = new AbortController();
  const onAbort = () => ctrl.abort();
  if (a.aborted || b.aborted) {
    ctrl.abort();
    return ctrl.signal;
  }
  a.addEventListener("abort", onAbort, { once: true });
  b.addEventListener("abort", onAbort, { once: true });
  return ctrl.signal;
}

const NO_REFRESH_ENDPOINTS = new Set([
  "/auth/refresh",
  "/auth/login",
  "/auth/register",
  "/auth/register/verify",
  "/auth/forgot-password",
  "/auth/reset-password",
]);

class ApiClient {
  private csrfToken: string | null = null;
  private refreshing: Promise<boolean> | null = null;

  get baseUrl() { return API_BASE_URL; }

  private async getCsrfToken(): Promise<string> {
    if (this.csrfToken) return this.csrfToken;
    const fromCookie = readCookie("csrfToken");
    if (fromCookie) return (this.csrfToken = fromCookie);
    const response = await fetch(`${API_BASE_URL}/auth/csrf`, { credentials: "include" });
    const payload = await response.json() as ApiEnvelope<{ csrfToken: string }>;
    if (!response.ok || !payload.ok) throw new ApiClientError(response.status, payload.ok ? { code: "CSRF_UNAVAILABLE", message: "Unable to start a secure form session." } : payload.error);
    return (this.csrfToken = payload.data.csrfToken);
  }

  private refreshOnce(): Promise<boolean> {
    this.refreshing ??= (async () => {
      try {
        const res = await fetch(`${API_BASE_URL}/auth/refresh`, {
          method: "POST",
          credentials: "include",
          headers: { "X-CSRF-Token": await this.getCsrfToken() },
        });
        if (res.status === 409) {
          // A concurrent refresh already succeeded and set the new cookie in the browser
          return true;
        }
        return res.ok;
      } catch {
        return false;
      } finally {
        setTimeout(() => { this.refreshing = null; }, 0);
      }
    })();
    return this.refreshing;
  }

  /** Renews the access cookie from the refresh cookie. Safe to call from many places at once. */
  refreshSession(): Promise<boolean> {
    return this.refreshOnce();
  }

  async fetchRaw(endpoint: string, options: RequestInit = {}, retrying = false): Promise<Response> {
    const method = (options.method || "GET").toUpperCase();
    const headers = new Headers(options.headers);
    if (options.body && !headers.has("Content-Type")) headers.set("Content-Type", "application/json");
    if (!/^(GET|HEAD|OPTIONS)$/.test(method)) headers.set("X-CSRF-Token", await this.getCsrfToken());

    const isBinary = options.body instanceof ArrayBuffer || options.body instanceof Uint8Array || options.body instanceof Blob;
    const timeoutSignal = typeof AbortSignal.timeout === "function" ? AbortSignal.timeout(isBinary ? 60000 : 15000) : null;
    const signal = combineSignals(options.signal, timeoutSignal);

    const response = await fetch(`${API_BASE_URL}${endpoint.startsWith("/") ? endpoint : `/${endpoint}`}`, {
      ...options,
      method,
      headers,
      signal,
      credentials: "include",
    });

    const normalizedPath = (endpoint.startsWith("/") ? endpoint : `/${endpoint}`).split("?")[0];
    if (response.status === 401 && !retrying && !NO_REFRESH_ENDPOINTS.has(normalizedPath)) {
      if (await this.refreshOnce()) {
        return this.fetchRaw(endpoint, options, true);
      }
    }

    if (response.status === 403 && !retrying && !/^(GET|HEAD|OPTIONS)$/.test(method)) {
      const failure = await response.clone().json().catch(() => null) as { error?: { code?: string } } | null;
      if (failure?.error?.code === "CSRF_REJECTED") {
        this.csrfToken = null;
        return this.fetchRaw(endpoint, options, true);
      }
    }

    return response;
  }

  async request<T>(endpoint: string, options: RequestInit = {}, retrying = false): Promise<T> {
    const response = await this.fetchRaw(endpoint, options, retrying);
    if (response.status === 204) return undefined as T;
    const payload = await response.json().catch(() => null) as ApiEnvelope<T> | null;
    if (response.ok && payload?.ok) return payload.data;
    const detail = payload && !payload.ok ? payload.error : { code: "NETWORK_ERROR", message: `Request failed with status ${response.status}.` };
    throw new ApiClientError(response.status, detail);
  }
}

const apiClient = new ApiClient();
export default apiClient;
