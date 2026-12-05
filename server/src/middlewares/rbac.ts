import type { RequestHandler } from "express";
import { env } from "../config/env.js";
import { logger } from "../config/logger.js";
import { UserRole } from "../models/User.model.js";

export function normalizedIp(ip: string | undefined): string {
  return (ip ?? "").trim().replace(/^::ffff:/i, "");
}

export function isAdminAllowed(email: string, role: UserRole): boolean {
  if (role !== UserRole.ADMIN) return false;
  if (env.ADMIN_EMAILS.size > 0 && !env.ADMIN_EMAILS.has(email.toLowerCase())) return false;
  return true;
}

function verifyAdminRequest(req: Parameters<RequestHandler>[0], res: Parameters<RequestHandler>[1]): boolean {
  if (!req.user) {
    res.status(401).json({ ok: false, error: { code: "UNAUTHENTICATED", message: "Authentication is required." } });
    return false;
  }

  if (!isAdminAllowed(req.user.email, req.user.role)) {
    logger.warn({ userId: req.user.id, path: req.path, ip: normalizedIp(req.ip) }, "blocked non-admin access attempt to admin endpoint");
    res.status(403).json({
      ok: false,
      error: { code: "FORBIDDEN", message: "You do not have permission to perform this action." },
    });
    return false;
  }

  if (env.ADMIN_ALLOWED_IPS.size > 0) {
    const clientIp = normalizedIp(req.ip);
    if (!env.ADMIN_ALLOWED_IPS.has(clientIp)) {
      logger.warn({ userId: req.user.id, path: req.path, ip: clientIp }, "blocked admin endpoint access from non-allowlisted IP");
      res.status(403).json({
        ok: false,
        error: { code: "FORBIDDEN", message: "Admin access is not allowed from this network address." },
      });
      return false;
    }
  }

  return true;
}

export const requireAdminAccess: RequestHandler = (req, res, next): void => {
  res.setHeader("Cache-Control", "private, no-store, max-age=0");
  res.setHeader("X-Robots-Tag", "noindex, nofollow");

  if (!verifyAdminRequest(req, res)) return;
  next();
};

export function requireRole(...allowedRoles: UserRole[]) {
  return ((req, res, next): void => {
    if (!req.user) {
      res.status(401).json({ ok: false, error: { code: "UNAUTHENTICATED", message: "Authentication is required." } });
      return;
    }

    if (!allowedRoles.includes(req.user.role)) {
      res.status(403).json({
        ok: false,
        error: { code: "FORBIDDEN", message: "You do not have permission to perform this action." },
      });
      return;
    }

    if (req.user.role === UserRole.ADMIN && !verifyAdminRequest(req, res)) {
      return;
    }

    next();
  }) as RequestHandler;
}

export function requirePermission(...permissions: string[]): RequestHandler {
  return (req, res, next): void => {
    if (!req.user) {
      res.status(401).json({ ok: false, error: { code: "UNAUTHENTICATED", message: "Authentication is required." } });
      return;
    }
    if (req.user.role !== UserRole.ADMIN && !permissions.every((permission) => req.user?.permissions.includes(permission))) {
      res.status(403).json({ ok: false, error: { code: "FORBIDDEN", message: "You do not have permission to perform this action." } });
      return;
    }
    next();
  };
}
