import { createApp } from "./app.js";
import { connectDatabase, disconnectDatabase } from "./config/database.js";
import { disconnectRedis } from "./config/redis.js";
import { seedDatabase } from "./config/seed.js";
import { env } from "./config/env.js";
import { logger } from "./config/logger.js";

async function bootstrap() {
  logger.info("Connecting to MongoDB Atlas...");
  await connectDatabase();
  logger.info("MongoDB Atlas connected successfully.");
  if (env.isProduction) {
    if (process.env.TRUST_PROXY === undefined) {
      logger.warn("TRUST_PROXY is not set. If the API sits behind a proxy or host (Render, Railway, Nginx...) set it to 1, otherwise every visitor shares one rate limit.");
    }
    if (!env.REDIS_URL) {
      logger.warn("REDIS_URL is not set: rate limits live in this process only. They reset on every restart and are not shared between instances.");
    }
    if (env.CLIENT_ORIGIN.includes("localhost") || env.CLIENT_ORIGIN.includes("127.0.0.1") || !env.CLIENT_ORIGIN.startsWith("https://")) {
      logger.warn({ clientOrigin: env.CLIENT_ORIGIN }, "CLIENT_ORIGIN should be an HTTPS production domain when NODE_ENV=production.");
    }
    if (env.GOOGLE_REDIRECT_URI && (env.GOOGLE_REDIRECT_URI.includes("localhost") || env.GOOGLE_REDIRECT_URI.includes("127.0.0.1"))) {
      logger.warn({ googleRedirectUri: env.GOOGLE_REDIRECT_URI }, "GOOGLE_REDIRECT_URI points to localhost in production.");
    }
    if (env.ADMIN_EMAILS.size === 0) {
      logger.warn("ADMIN_EMAILS is empty in production: no new admin accounts can be provisioned automatically.");
    }
  }
  if (!env.isProduction && process.env.SEED_ON_BOOT === "true") {
    await seedDatabase();
  }

  const app = createApp();

  const server = app.listen(env.PORT, "0.0.0.0", () => {
    logger.info({ port: env.PORT, environment: env.NODE_ENV }, "API listening");
  });

  let shuttingDown = false;
  const handleShutdown = (signal: string) => {
    if (shuttingDown) return;
    shuttingDown = true;
    logger.info({ signal }, "graceful shutdown started");
    server.close(async (error) => {
      try {
        await disconnectDatabase();
        await disconnectRedis();
        if (error) {
          logger.error({ err: error }, "HTTP server closed with an error");
          process.exit(1);
          return;
        }
        logger.info("graceful shutdown complete");
        process.exit(0);
      } catch (disconnectError) {
        logger.error({ err: disconnectError }, "database shutdown failed");
        process.exit(1);
      }
    });
    setTimeout(() => {
      logger.error("graceful shutdown timed out");
      process.exit(1);
    }, 25_000).unref();
  };

  process.on("SIGTERM", () => handleShutdown("SIGTERM"));
  process.on("SIGINT", () => handleShutdown("SIGINT"));
  process.on("unhandledRejection", (reason) => {
    logger.error({ err: reason }, "unhandled promise rejection");
  });
}

bootstrap().catch((err) => {
  logger.fatal({ err }, "API bootstrap failed");
  process.exit(1);
});
