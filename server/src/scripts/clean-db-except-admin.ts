/**
 * Removes every document across the database (courses, lessons, mentors, applications,
 * reviews, audit logs, AI chats, media assets, OTPs, and non-admin user accounts/sessions)
 * while preserving the admin account(s) along with their OAuth links and active sessions.
 *
 *   Dry-run preview : npm run db:clean-except-admin --prefix server
 *   Execute (dev)   : CONFIRM=yes npm run db:clean-except-admin --prefix server
 *   Execute (prod)  : CONFIRM=yes node dist/scripts/clean-db-except-admin.js
 *
 * Optional: set ADMIN_EMAIL=you@example.com to keep only one specific admin user.
 * Nothing is deleted unless CONFIRM=yes is set.
 */
import mongoose from "mongoose";
import { connectDatabase, disconnectDatabase } from "../config/database.js";
import { UserRole } from "../models/User.model.js";
import { op } from "../utils/mongo.js";

export type CleanupCollectionStats = {
  before: number;
  deleted: number;
  after: number;
};

export type CleanupResult = {
  dryRun: boolean;
  preservedAdmins: Array<{ id: string; email: string; role: string }>;
  collections: Record<string, CleanupCollectionStats>;
};

export interface CollectionLike {
  countDocuments(filter?: Record<string, unknown>): Promise<number>;
  find(filter: Record<string, unknown>, options?: Record<string, unknown>): {
    toArray(): Promise<Array<Record<string, unknown>>>;
  };
  deleteMany(filter: Record<string, unknown>): Promise<{ deletedCount?: number }>;
}

export interface DbLike {
  listCollections(): { toArray(): Promise<Array<{ name: string }>> };
  collection(name: string): CollectionLike;
}

const USER_OWNED_AUTH_COLLECTIONS = new Set(["oauthaccounts", "refreshtokens"]);

export async function cleanDatabaseExceptAdmins(
  db: DbLike,
  options: { confirm: boolean; adminEmail?: string }
): Promise<CleanupResult> {
  const emailFilter = options.adminEmail?.trim().toLowerCase();
  const userQuery: Record<string, unknown> = emailFilter
    ? { email: emailFilter, role: UserRole.ADMIN }
    : { role: UserRole.ADMIN };

  const usersCol = db.collection("users");
  const admins = await usersCol.find(userQuery, { projection: { _id: 1, email: 1, role: 1 } }).toArray();
  if (admins.length === 0) {
    throw new Error(
      emailFilter
        ? `Refusing to clean database: no admin user found with email "${emailFilter}".`
        : "Refusing to clean database: no admin user found to preserve."
    );
  }

  const adminIds = admins.map((doc) => doc._id);
  const preservedAdmins = admins.map((doc) => ({
    id: String(doc._id),
    email: String(doc.email ?? ""),
    role: String(doc.role ?? ""),
  }));

  const rawCols = await db.listCollections().toArray();
  const colNames = rawCols
    .map((entry) => entry.name)
    .filter((name) => !name.startsWith("system."))
    .sort((a, b) => a.localeCompare(b));

  const collections: Record<string, CleanupCollectionStats> = {};
  for (const name of colNames) {
    const col = db.collection(name);
    const before = await col.countDocuments({});

    let filter: Record<string, unknown> = {};
    if (name === "users") {
      filter = { _id: op({ $nin: adminIds }) };
    } else if (USER_OWNED_AUTH_COLLECTIONS.has(name)) {
      filter = { userId: op({ $nin: adminIds }) };
    }

    if (!options.confirm) {
      const wouldDelete = await col.countDocuments(filter);
      collections[name] = { before, deleted: wouldDelete, after: Math.max(0, before - wouldDelete) };
      continue;
    }

    const result = await col.deleteMany(filter);
    const deleted = result.deletedCount ?? 0;
    const after = await col.countDocuments({});
    collections[name] = { before, deleted, after };
  }

  return { dryRun: !options.confirm, preservedAdmins, collections };
}

async function main() {
  const confirm = process.env.CONFIRM === "yes";
  const adminEmail = process.env.ADMIN_EMAIL;

  await connectDatabase();
  const db = mongoose.connection.db;
  if (!db) throw new Error("MongoDB database handle is unavailable.");

  const summary = await cleanDatabaseExceptAdmins(db as unknown as DbLike, { confirm, adminEmail });

  console.log(confirm ? "Database cleanup completed:" : "DRY RUN (no changes made — run with CONFIRM=yes to delete):");
  console.log("Preserved admin(s):", summary.preservedAdmins.map((a) => `${a.email} (${a.id})`).join(", "));
  for (const [name, stats] of Object.entries(summary.collections)) {
    if (stats.before === 0 && stats.deleted === 0) continue;
    const verb = confirm ? "deleted" : "would delete";
    console.log(`  - ${name}: ${stats.before} -> ${stats.after} (${verb} ${stats.deleted})`);
  }

  await disconnectDatabase();
}

if (process.argv[1] && /clean-db-except-admin\.(ts|js)$/.test(process.argv[1])) {
  main().catch(async (error) => {
    console.error("Database cleanup failed:", error instanceof Error ? error.message : error);
    await mongoose.disconnect().catch(() => undefined);
    process.exit(1);
  });
}
