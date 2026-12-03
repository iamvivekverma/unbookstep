import { Redis } from "ioredis";
import { RedisStore } from "rate-limit-redis";
import { env } from "./env.js";
import { logger } from "./logger.js";

let redisClient: Redis | null = null;
let isRedisReady = false;

export function getRedisClient(): Redis | null {
  const redisUrl = env.NODE_ENV === "test" ? process.env.TEST_REDIS_URL?.trim() : env.REDIS_URL;
  if (!redisUrl) return null;
  if (redisClient) return redisClient;

  try {
    redisClient = new Redis(redisUrl, {
      maxRetriesPerRequest: 1,
      enableOfflineQueue: true,
      connectTimeout: 10000,
      lazyConnect: true,
      retryStrategy(times) {
        if (times > 5) {
          logger.warn("[redis] Reconnection attempts exceeded. Operating with in-memory fallback.");
          return null;
        }
        return Math.min(times * 500, 3000);
      },
    });

    redisClient.on("connect", () => {
      logger.info("[redis] Connected to Redis instance");
    });

    redisClient.on("ready", () => {
      isRedisReady = true;
      logger.info("[redis] Redis client ready");
    });

    redisClient.on("error", (err) => {
      isRedisReady = false;
      logger.warn({ message: err.message }, "[redis] Connection issue; rate limiting continues via memory store");
    });

    redisClient.on("close", () => {
      isRedisReady = false;
    });

    // Attempt non-blocking connection
    redisClient.connect().catch((err) => {
      logger.warn({ message: err.message }, "[redis] Initial connect failed; using memory store fallback");
    });

    return redisClient;
  } catch (error) {
    logger.warn({ err: error }, "[redis] Initialization failed; using memory store fallback");
    return null;
  }
}

export function createRedisRateLimitStore(prefix: string = "rl:") {
  const client = getRedisClient();
  if (!client) return undefined;

  return new RedisStore({
    sendCommand: (...args: string[]) => client.call(args[0], ...args.slice(1)) as any,
    prefix,
  });
}

export async function disconnectRedis(): Promise<void> {
  if (redisClient) {
    try {
      await redisClient.quit();
    } catch {
      redisClient.disconnect();
    }
    redisClient = null;
    isRedisReady = false;
  }
}
