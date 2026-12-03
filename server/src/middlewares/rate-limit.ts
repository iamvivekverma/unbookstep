import rateLimit, { ipKeyGenerator, type Options } from "express-rate-limit";
import { createRedisRateLimitStore } from "../config/redis.js";
import { env } from "../config/env.js";

export function createRateLimit(options: Partial<Options> & Pick<Options, "windowMs" | "limit">, prefix: string = "rl:general:") {
  const store = createRedisRateLimitStore(prefix);

  // If Redis is configured but unreachable, let requests through instead of failing every
  // rate-limited route with a 500 (a Redis outage must not become an API outage).
  const limiterOptions: Partial<Options> = {
    standardHeaders: "draft-8",
    legacyHeaders: false,
    passOnStoreError: true,
    // Signed-in people are limited per account, everyone else per IP. (This only works on routes
    // mounted AFTER authenticate(); the site-wide limiter in app.ts runs first and is IP-only.)
    keyGenerator: (req) => req.user?.id ?? ipKeyGenerator(req.ip ?? "0.0.0.0"),
    message: { ok: false, error: { code: "RATE_LIMITED", message: "Too many requests. Please try again later." } },
    ...(store ? { store } : {}),
    ...options,
  };
  return rateLimit(limiterOptions);
}

export const authIpRateLimit = createRateLimit(
  {
    // Generous on purpose: colleges and hostels share one public IP, so this is a ceiling
    // against credential stuffing across many emails, not a per-student limit.
    windowMs: 15 * 60_000,
    limit: 100,
    keyGenerator: (req) => ipKeyGenerator(req.ip ?? "0.0.0.0"),
  },
  "rl:auth-ip:"
);

export const authRateLimit = createRateLimit(
  {
    windowMs: 15 * 60_000,
    limit: 10,
    keyGenerator: (req) => `${ipKeyGenerator(req.ip ?? "0.0.0.0")}:${String(req.body?.email ?? "").trim().toLowerCase()}`,
  },
  "rl:auth:"
);

// Asking for a code costs an email, so it is the thing bots go after. Each address is also capped in
// the database (cooldown + hourly limit, see otp.service.ts); this is the ceiling for one IP.
export const otpSendIpRateLimit = createRateLimit(
  {
    windowMs: 60 * 60_000,
    limit: env.OTP_MAX_SENDS_PER_IP_PER_HOUR,
    keyGenerator: (req) => ipKeyGenerator(req.ip ?? "0.0.0.0"),
  },
  "rl:otp-send-ip:"
);

// Guessing codes. Each code also dies after a few wrong tries (see otp.service.ts), so this only
// slows down one IP. Generous because a whole class or hostel can share an IP: it scales with the
// send limit, because every sign-up needs at least one attempt.
export const otpVerifyIpRateLimit = createRateLimit(
  {
    windowMs: 15 * 60_000,
    limit: Math.max(150, env.OTP_MAX_SENDS_PER_IP_PER_HOUR * 2),
    keyGenerator: (req) => ipKeyGenerator(req.ip ?? "0.0.0.0"),
  },
  "rl:otp-verify-ip:"
);

export const publicWriteRateLimit = createRateLimit(
  {
    windowMs: 60_000,
    limit: 60,
  },
  "rl:write:"
);

export const aiRateLimit = createRateLimit(
  {
    windowMs: 60_000,
    limit: 20,
  },
  "rl:ai:"
);

export const adminRateLimit = createRateLimit(
  {
    windowMs: 60_000,
    limit: 120,
  },
  "rl:admin:"
);
