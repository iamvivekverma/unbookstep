import type { Request, Response, NextFunction } from "express";
import { Error as MongooseError } from "mongoose";
import { env } from "../config/env.js";
import { logger } from "../config/logger.js";
import { ApiError } from "../utils/api-error.js";

/** Express's body parser (and similar) throws errors that carry their own 4xx status. */
function clientErrorStatus(err: unknown): number | null {
  if (typeof err !== "object" || err === null) return null;
  const { status, statusCode } = err as { status?: unknown; statusCode?: unknown };
  const value = typeof status === "number" ? status : statusCode;
  return typeof value === "number" && value >= 400 && value < 500 ? value : null;
}

export function errorHandler(
  err: unknown,
  req: Request,
  res: Response,
  _next: NextFunction
): void {
  let statusCode = 500;
  let code = "INTERNAL_ERROR";
  let message = "An unexpected error occurred.";
  let fields: Array<{ path: string; message: string }> | undefined;
  let retryAfterSeconds: number | undefined;

  if (err instanceof ApiError) {
    ({ statusCode, code, message, fields, retryAfterSeconds } = err);
  } else if (clientErrorStatus(err) !== null) {
    // Malformed JSON, an oversized body and similar are the caller's mistake, not a server fault.
    statusCode = clientErrorStatus(err)!;
    code = statusCode === 413 ? "PAYLOAD_TOO_LARGE" : "BAD_REQUEST";
    message = statusCode === 413 ? "The request is too large." : "The request could not be read. Check that it is valid JSON.";
  } else if (err instanceof MongooseError.ValidationError) {
    statusCode = 422;
    code = "VALIDATION_ERROR";
    message = "The request contains invalid data.";
    fields = Object.entries(err.errors).map(([path, value]) => ({ path, message: value.message }));
  } else if (err instanceof MongooseError.CastError) {
    statusCode = 404;
    code = "NOT_FOUND";
    message = "The requested resource was not found.";
  } else if (typeof err === "object" && err !== null && "code" in err && (err as { code?: number }).code === 11000) {
    statusCode = 409;
    code = "CONFLICT";
    message = "A record with that value already exists.";
  }

  // Only real server faults are errors with a stack trace. A 4xx is the caller's doing (a wrong
  // password, a bad form, a blocked origin) and would otherwise bury the alerts that matter.
  // The path is logged without its query string, which can carry one-time codes.
  const context = { requestId: req.id, statusCode, code, method: req.method, path: req.path };
  if (statusCode >= 500) logger.error({ err, ...context }, "request failed");
  else logger.warn(context, "request rejected");
  if (retryAfterSeconds) res.setHeader("Retry-After", String(retryAfterSeconds));
  res.status(statusCode).json({
    ok: false,
    error: {
      code,
      message,
      ...(fields?.length ? { fields } : {}),
      ...(retryAfterSeconds ? { retryAfterSeconds } : {}),
      ...(env.NODE_ENV === "development" && err instanceof Error ? { requestId: req.id } : {}),
    },
  });
}
