import pino, { type DestinationStream } from "pino";
import { env } from "./env.js";

/**
 * Everything that must never reach a log line.
 *
 * pino-http logs the request AND the response headers, so "Set-Cookie" has to be hidden as
 * well: it carries the access token and the refresh token on every login and every refresh.
 */
export const LOG_REDACT_PATHS = [
  "req.headers.authorization",
  "req.headers.cookie",
  'req.headers["proxy-authorization"]',
  'req.headers["x-csrf-token"]',
  'res.headers["set-cookie"]',
  "req.body.password",
  "req.body.currentPassword",
  "req.body.newPassword",
  "req.body.token",
  "req.body.code",
  "refreshToken",
  "accessToken",
];

/** A factory (rather than only a singleton) so tests can capture output and check the redaction. */
export function createLogger(destination?: DestinationStream, level: string = env.LOG_LEVEL) {
  return pino(
    {
      level,
      redact: { paths: LOG_REDACT_PATHS, censor: "[REDACTED]" },
      base: { service: "unbookstep-api", environment: env.NODE_ENV },
    },
    destination
  );
}

export const logger = createLogger();
