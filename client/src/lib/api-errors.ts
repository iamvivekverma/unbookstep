import { ApiClientError } from "@/api/client";

/** The sentence to show for a failed request. */
export function errorMessage(error: unknown, fallback = "Something went wrong. Please try again."): string {
  if (!(error instanceof ApiClientError)) return "We couldn't reach the server. Check your connection and try again.";
  const first = error.detail.fields?.[0]?.message;
  return first ?? error.detail.message ?? fallback;
}

/** Field-level problems from the server, keyed by field name, for showing under the matching input. */
export function serverFieldErrors(error: unknown): Record<string, string> {
  const out: Record<string, string> = {};
  if (!(error instanceof ApiClientError)) return out;
  for (const field of error.detail.fields ?? []) {
    const key = field.path.split(".")[0];
    if (key && !(key in out)) out[key] = field.message;
  }
  return out;
}

export const errorCode = (error: unknown): string | null => (error instanceof ApiClientError ? error.detail.code : null);
export const retryAfter = (error: unknown): number | null => (error instanceof ApiClientError ? error.detail.retryAfterSeconds ?? null : null);
