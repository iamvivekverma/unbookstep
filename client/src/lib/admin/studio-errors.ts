import { ApiClientError } from "@/api/client";

/**
 * The sentence to show when saving fails. A rule that was broken (a taken address, a course type that does not fit)
 * has a full explanation in `message`; a form that was filled in wrongly names the field, so show that.
 */
export function studioMessage(error: unknown): string {
  if (!(error instanceof ApiClientError)) return "We couldn't reach the server. Check your connection and try again.";
  if (error.detail.code === "VALIDATION_ERROR") {
    const first = error.detail.fields?.[0];
    if (first?.message) {
      return first.path ? `${first.path}: ${first.message}` : first.message;
    }
    return error.detail.message;
  }
  return error.detail.message ?? "Something went wrong. Please try again.";
}
