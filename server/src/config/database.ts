import mongoose from "mongoose";
import { env } from "./env.js";

/**
 * Global mongoose behaviour, kept in one place so tests can switch on exactly the protections
 * production uses. (A test that skips this would pass even when real queries are broken by
 * sanitizeFilter, which is how that bug went unnoticed.)
 */
export function configureMongoose(): void {
  mongoose.set("strictQuery", true);
  mongoose.set("sanitizeFilter", true);
}

export async function connectDatabase(): Promise<typeof mongoose> {
  configureMongoose();

  mongoose.connection.on("error", (error) => {
    console.error("[database] connection error", { message: error.message });
  });
  mongoose.connection.on("disconnected", () => console.warn("[database] disconnected"));

  return mongoose.connect(env.MONGODB_URI, {
    maxPoolSize: 20,
    minPoolSize: env.NODE_ENV === "production" ? 5 : 0,
    serverSelectionTimeoutMS: 10_000,
    socketTimeoutMS: 45_000,
  });
}

export async function disconnectDatabase(): Promise<void> {
  await mongoose.disconnect();
}
