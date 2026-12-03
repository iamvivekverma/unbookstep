import { randomBytes } from "node:crypto";
import dotenv from "dotenv";
import { z } from "zod";

dotenv.config();

const isProduction = process.env.NODE_ENV === "production";

function secret(name: string): string {
  const value = process.env[name]?.trim();
  if (value && value.length >= 32) return value;
  if (isProduction) {
    throw new Error(`${name} must be set to a random value of at least 32 characters in production.`);
  }
  // An ephemeral development secret avoids unsafe, checked-in defaults.
  return randomBytes(48).toString("base64url");
}

const rawSchema = z.object({
  NODE_ENV: z.enum(["development", "production", "test"]).default("development"),
  PORT: z.coerce.number().int().min(1).max(65535).default(5001),
  API_PREFIX: z.string().regex(/^\//).default("/api/v1"),
  CORS_ORIGINS: z.string().default(process.env.CORS_ORIGIN ?? "http://localhost:3000"),
  CLIENT_ORIGIN: z.string().url().default("http://localhost:3000"),
  MONGODB_URI: z.string().min(1),
  REDIS_URL: z.string().optional(),
  COOKIE_DOMAIN: z.string().optional(),
  COOKIE_SECRET: z.string().optional(),
  JWT_ACCESS_EXPIRES_IN: z.string().default("15m"),
  REFRESH_TOKEN_TTL_DAYS: z.coerce.number().int().min(1).max(90).default(7),
  LOG_LEVEL: z.enum(["fatal", "error", "warn", "info", "debug", "trace", "silent"]).default("info"),
  TRUST_PROXY: z.union([z.enum(["true", "false"]), z.coerce.number().int().min(0)]).default("false"),
  SMTP_HOST: z.string().min(1).optional(),
  SMTP_PORT: z.coerce.number().int().min(1).max(65535).default(587),
  SMTP_USER: z.string().min(1).optional(),
  SMTP_PASS: z.string().min(1).optional(),
  EMAIL_FROM: z.string().min(1).default("Un BookStep <no-reply@unbookstep.space>"),
  ADMIN_EMAILS: z.string().optional(),
  ADMIN_ALLOWED_IPS: z.string().optional(),
  // Email one-time codes (sign-up and mentor applications). The defaults are sensible for production.
  OTP_TTL_MINUTES: z.coerce.number().int().min(1).max(60).default(10),
  OTP_MAX_ATTEMPTS: z.coerce.number().int().min(1).max(10).default(5),
  OTP_RESEND_COOLDOWN_SECONDS: z.coerce.number().int().min(0).max(3600).default(60),
  OTP_MAX_SENDS_PER_HOUR: z.coerce.number().int().min(1).max(20).default(5),
  // One public IP is often shared by a whole college or hostel, so this is a ceiling against a
  // single bot, not a per-student limit.
  OTP_MAX_SENDS_PER_IP_PER_HOUR: z.coerce.number().int().min(1).max(10_000).default(60),
  // Comma-separated extra domains to refuse (on top of the built-in throw-away mailbox list).
  BLOCKED_EMAIL_DOMAINS: z.string().optional(),
  GOOGLE_CLIENT_ID: z.string().optional(),
  GOOGLE_CLIENT_SECRET: z.string().optional(),
  GOOGLE_REDIRECT_URI: z.string().url().optional(),
  APPLE_CLIENT_ID: z.string().optional(),
  APPLE_TEAM_ID: z.string().optional(),
  APPLE_KEY_ID: z.string().optional(),
  APPLE_PRIVATE_KEY: z.string().optional(),
  APPLE_REDIRECT_URI: z.string().url().optional(),
  // Student AI provider configurations (P0-6)
  GROQ_API_KEY: z.string().optional(),
  GROQ_MODEL: z.string().optional(),
  OPENROUTER_API_KEY: z.string().optional(),
  OPENROUTER_MODEL: z.string().optional(),
  GEMINI_API_KEY: z.string().optional(),
  GEMINI_MODEL: z.string().optional(),
  // NOTE: z.coerce.boolean() treats the string "false" as true, so parse the flag explicitly.
  STUDENT_AI_ENABLED: z.enum(["true", "false", "1", "0"]).default("true").transform((value) => value === "true" || value === "1"),
  // Site-wide ceiling per IP address, per minute. Many students can share one public IP (a campus,
  // a hostel, a mobile carrier), so raise it if learners on shared networks report "too many requests".
  GLOBAL_RATE_LIMIT_PER_MINUTE: z.coerce.number().int().min(30).default(300),
  // These are the only place the Study Assistant limits are defined. The defaults match .env.example.
  STUDENT_AI_DAILY_LIMIT: z.coerce.number().int().min(1).default(30),
  STUDENT_AI_GLOBAL_DAILY_CAP: z.coerce.number().int().min(1).default(3000),
  STUDENT_AI_MAX_CONCURRENT: z.coerce.number().int().min(1).default(15),
  STUDENT_AI_RETENTION_DAYS: z.coerce.number().int().min(1).default(90),
  // Hard cap for one answer. A provider that stalls must not hold a concurrency slot for minutes.
  STUDENT_AI_TIMEOUT_SECONDS: z.coerce.number().int().min(5).max(300).default(60),
  STUDENT_AI_MODEL: z.string().optional(),
});

const raw = rawSchema.parse(process.env);
const origins = raw.CORS_ORIGINS.split(",")
  .map((origin) => origin.trim().replace(/\/$/, ""))
  .filter(Boolean);

if (!origins.every((origin) => z.string().url().safeParse(origin).success)) {
  throw new Error("CORS_ORIGINS must be a comma-separated list of absolute origins.");
}

// Sign-up, email verification and password reset all depend on email. If SMTP is missing in
// production the API would still answer "check your inbox" while nothing is ever sent, so
// refuse to start and say exactly what is missing.
if (raw.NODE_ENV === "production" && !(raw.SMTP_HOST && raw.SMTP_USER && raw.SMTP_PASS)) {
  throw new Error("SMTP_HOST, SMTP_USER and SMTP_PASS must be set in production, otherwise no verification or password-reset email can be sent.");
}

export const env = {
  ...raw,
  CLIENT_ORIGIN: raw.CLIENT_ORIGIN.replace(/\/$/, ""),
  CORS_ORIGINS: origins,
  TRUST_PROXY: raw.TRUST_PROXY === "true" ? 1 : typeof raw.TRUST_PROXY === "number" ? raw.TRUST_PROXY : 0,
  COOKIE_SECRET: raw.COOKIE_SECRET && raw.COOKIE_SECRET.length >= 32 ? raw.COOKIE_SECRET : secret("COOKIE_SECRET"),
  JWT_ACCESS_SECRET: secret("JWT_ACCESS_SECRET"),
  ADMIN_EMAILS: new Set(
    (raw.ADMIN_EMAILS ?? "")
      .split(",")
      .map((email) => email.trim().toLowerCase())
      .filter(Boolean)
  ),
  ADMIN_ALLOWED_IPS: new Set(
    (raw.ADMIN_ALLOWED_IPS ?? "")
      .split(",")
      .map((ip) => ip.trim().replace(/^::ffff:/i, ""))
      .filter(Boolean)
  ),
  isProduction: raw.NODE_ENV === "production",
} as const;

export type Env = typeof env;
