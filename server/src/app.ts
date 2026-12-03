import express, { type Express, type RequestHandler } from "express";
import cors from "cors";
import helmet from "helmet";
import cookieParser from "cookie-parser";
import pinoHttp from "pino-http";
import { env } from "./config/env.js";
import apiRouter from "./routes/index.js";
import { errorHandler } from "./middlewares/errorHandler.js";
import { logger } from "./config/logger.js";
import { createRateLimit } from "./middlewares/rate-limit.js";
import { ipKeyGenerator } from "express-rate-limit";
import { ApiError } from "./utils/api-error.js";

/**
 * With TRUST_PROXY=0 the API sees the proxy's address for every visitor, so all rate limits (login,
 * sign-up codes, the site-wide ceiling) would be shared by EVERYONE. A forwarded-for header on a
 * request is the giveaway that a proxy is in front, so say so once, loudly.
 */
export function createProxyMisconfigurationWarning(trustProxyHops: number, warn: (message: string) => void): RequestHandler {
  let warned = false;
  return (req, _res, next) => {
    if (!warned && trustProxyHops === 0 && req.headers["x-forwarded-for"]) {
      warned = true;
      warn("Requests arrive with X-Forwarded-For but TRUST_PROXY is 0, so every visitor shares one IP and one rate limit. Set TRUST_PROXY to the number of proxies in front of the API (usually 1).");
    }
    next();
  };
}

export function createApp(): Express {
  const app = express();
  app.disable("x-powered-by");
  app.set("trust proxy", env.TRUST_PROXY);
  app.use(createProxyMisconfigurationWarning(env.TRUST_PROXY, (message) => logger.warn(message)));
  app.use(pinoHttp({ logger, genReqId: (req) => req.headers["x-request-id"]?.toString().slice(0, 128) || crypto.randomUUID() }));

  app.use(
    helmet({
      contentSecurityPolicy: false,
      crossOriginResourcePolicy: { policy: "same-site" },
    })
  );

  app.use(
    cors({
      origin(origin, callback) {
        if (!origin || env.CORS_ORIGINS.includes(origin.replace(/\/$/, ""))) return callback(null, true);
        return callback(new ApiError(403, "CORS_REJECTED", "This origin is not allowed to use the API."));
      },
      credentials: true,
      methods: ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
      allowedHeaders: ["Content-Type", "Authorization", "X-CSRF-Token", "X-Request-Id"],
      maxAge: 600,
    })
  );

  app.use(express.json({ limit: "1mb", type: ["application/json", "application/*+json"] }));
  // Apple posts the OAuth callback as urlencoded form data.
  app.use(express.urlencoded({ extended: false, limit: "32kb" }));
  app.use(cookieParser(env.COOKIE_SECRET));
  app.use(createRateLimit({
    windowMs: 60_000,
    limit: env.GLOBAL_RATE_LIMIT_PER_MINUTE,
    // Runs before sign-in is checked, so it can only ever be per IP.
    keyGenerator: (req) => ipKeyGenerator(req.ip ?? "0.0.0.0"),
    skip: (req) => req.path.startsWith(`${env.API_PREFIX}/health`),
  }));

  app.use(env.API_PREFIX, apiRouter);

  app.use((req, res) => {
    res.status(404).json({ ok: false, error: { code: "NOT_FOUND", message: "Endpoint not found." } });
  });

  app.use(errorHandler);

  return app;
}
