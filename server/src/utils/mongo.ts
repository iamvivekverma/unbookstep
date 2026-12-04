import { trusted } from "mongoose";

/**
 * Marks a query-operator object that WE wrote (for example `{ $in: ids }` or `{ $gt: date }`)
 * as safe.
 *
 * The API turns on mongoose's `sanitizeFilter` option (see config/database.ts) so that a
 * request body such as `{ "email": { "$ne": null } }` can never become a query operator.
 * The side effect is that mongoose also rewrites operators written in our own code into an
 * `$eq` match that can never succeed, so the query throws a CastError (shown to the user as
 * "not found"). Wrapping our own operators with `op()` keeps that protection switched on
 * while letting developer-written operators work.
 *
 * Only ever wrap literals written in source code or values that were already validated.
 * Never pass anything taken straight from `req.body`, `req.query` or `req.params`.
 */
export const op = <T extends Record<string, unknown>>(operators: T): T => trusted(operators) as T;

export function isDuplicateKeyError(error: unknown): boolean {
  return typeof error === "object" && error !== null && (error as { code?: unknown }).code === 11000;
}
