export class ApiError extends Error {
  readonly statusCode: number;
  readonly code: string;
  readonly fields?: Array<{ path: string; message: string }>;
  /** Set on throttling errors so the browser can show a countdown. Also sent as a Retry-After header. */
  readonly retryAfterSeconds?: number;

  constructor(statusCode: number, code: string, message: string, fields?: Array<{ path: string; message: string }>, retryAfterSeconds?: number) {
    super(message);
    this.statusCode = statusCode;
    this.code = code;
    this.fields = fields;
    this.retryAfterSeconds = retryAfterSeconds;
  }
}

export const notFound = (resource: string) => new ApiError(404, "NOT_FOUND", `${resource} was not found.`);
export const forbidden = () => new ApiError(403, "FORBIDDEN", "You do not have permission to perform this action.");
