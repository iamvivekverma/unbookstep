import type { Request, Response, NextFunction, RequestHandler } from "express";
import jwt from "jsonwebtoken";
import { env } from "../config/env.js";
import { UserModel, UserRole, UserStatus } from "../models/User.model.js";

export interface AuthenticatedUser {
  id: string;
  email: string;
  role: UserRole;
  permissions: string[];
  tokenVersion: number;
}

declare global {
  namespace Express {
    interface Request {
      user?: AuthenticatedUser;
      id: string;
    }
  }
}

interface AccessTokenPayload {
  sub: string;
  email: string;
  role: UserRole;
  tokenVersion: number;
}

export const authenticate: RequestHandler = async (req, res, next): Promise<void> => {
  try {
    let token: string | undefined = req.cookies?.accessToken;

    const authHeader = req.headers.authorization;
    if (!token && authHeader?.startsWith("Bearer ")) {
      token = authHeader.split(" ")[1];
    }

    if (!token) {
      res.status(401).json({ ok: false, error: { code: "UNAUTHENTICATED", message: "Authentication is required. Please sign in." } });
      return;
    }

    const decoded = jwt.verify(token, env.JWT_ACCESS_SECRET) as AccessTokenPayload;
    const user = await UserModel.findById(decoded.sub).select("email role permissions status tokenVersion").lean();
    if (!user || user.status !== UserStatus.ACTIVE || user.tokenVersion !== decoded.tokenVersion) {
      res.status(401).json({ ok: false, error: { code: "SESSION_INVALID", message: "Your session is no longer valid. Please sign in again." } });
      return;
    }
    req.user = { id: user._id.toString(), email: user.email, role: user.role, permissions: user.permissions, tokenVersion: user.tokenVersion };
    next();
  } catch (err: unknown) {
    if (err instanceof jwt.TokenExpiredError) {
      res.status(401).json({ ok: false, error: { code: "ACCESS_TOKEN_EXPIRED", message: "Your session has expired. Please refresh it." } });
      return;
    }
    res.status(401).json({ ok: false, error: { code: "UNAUTHENTICATED", message: "Authentication is required." } });
  }
};

export const optionalAuthenticate: RequestHandler = async (req, _res, next): Promise<void> => {
  try {
    let token: string | undefined = req.cookies?.accessToken;
    const authHeader = req.headers.authorization;
    if (!token && authHeader?.startsWith("Bearer ")) {
      token = authHeader.split(" ")[1];
    }
    if (!token) return next();

    const decoded = jwt.verify(token, env.JWT_ACCESS_SECRET) as AccessTokenPayload;
    const user = await UserModel.findById(decoded.sub).select("email role permissions status tokenVersion").lean();
    if (user && user.status === UserStatus.ACTIVE && user.tokenVersion === decoded.tokenVersion) {
      req.user = { id: user._id.toString(), email: user.email, role: user.role, permissions: user.permissions, tokenVersion: user.tokenVersion };
    }
  } catch {
    // Leave req.user undefined for anonymous / expired sessions
  }
  next();
};
