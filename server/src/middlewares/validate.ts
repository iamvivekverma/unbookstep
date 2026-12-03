import type { RequestHandler } from "express";
import { type ZodTypeAny } from "zod";
import { ApiError } from "../utils/api-error.js";

type Schemas = { body?: ZodTypeAny; params?: ZodTypeAny; query?: ZodTypeAny };

export function validate(schemas: Schemas): RequestHandler {
  return async (req, _res, next): Promise<void> => {
    try {
      if (schemas.params) req.params = await schemas.params.parseAsync(req.params) as typeof req.params;
      if (schemas.query) req.query = await schemas.query.parseAsync(req.query) as typeof req.query;
      if (schemas.body) req.body = await schemas.body.parseAsync(req.body);
      next();
    } catch (error) {
      const issues = error instanceof Error && "issues" in error
        ? (error as { issues: Array<{ path: Array<string | number>; message: string }> }).issues
        : [];
      next(new ApiError(422, "VALIDATION_ERROR", "The request contains invalid data.", issues.map((issue) => ({ path: issue.path.join("."), message: issue.message }))));
    }
  };
}
