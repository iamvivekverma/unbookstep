import { randomBytes, timingSafeEqual } from "node:crypto";
import type { RequestHandler } from "express";
import { env } from "../config/env.js";

const cookieOptions = {
  httpOnly: false,
  secure: env.isProduction,
  sameSite: "lax" as const,
  path: env.API_PREFIX,
  ...(env.COOKIE_DOMAIN ? { domain: env.COOKIE_DOMAIN } : {}),
};

export function ensureCsrfToken(req: Parameters<RequestHandler>[0], res: Parameters<RequestHandler>[1]): string {
  const existing = req.cookies?.csrfToken;
  if (typeof existing === "string" && existing.length >= 32) return existing;
  const token = randomBytes(32).toString("base64url");
  res.cookie("csrfToken", token, cookieOptions);
  return token;
}

export const requireCsrf: RequestHandler = (req, res, next): void => {
  const origin = req.get("origin");
  if (origin && !env.CORS_ORIGINS.includes(origin.replace(/\/$/, ""))) {
    res.status(403).json({ ok: false, error: { code: "CSRF_REJECTED", message: "Request origin is not allowed." } });
    return;
  }
  const cookieToken = req.cookies?.csrfToken;
  const headerToken = req.get("x-csrf-token");
  if (typeof cookieToken !== "string" || typeof headerToken !== "string" || cookieToken.length !== headerToken.length || !timingSafeEqual(Buffer.from(cookieToken), Buffer.from(headerToken))) {
    res.status(403).json({ ok: false, error: { code: "CSRF_REJECTED", message: "Your form session has expired. Refresh and try again." } });
    return;
  }
  next();
};
