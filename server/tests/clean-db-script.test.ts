import assert from "node:assert/strict";
import test from "node:test";

process.env.NODE_ENV = "test";
process.env.LOG_LEVEL = "silent";
process.env.MONGODB_URI ??= "mongodb://127.0.0.1:27017/unused";

import { cleanDatabaseExceptAdmins, type CollectionLike, type DbLike } from "../src/scripts/clean-db-except-admin.js";

function matchesFilter(doc: Record<string, unknown>, filter: Record<string, unknown>): boolean {
  for (const [key, expected] of Object.entries(filter)) {
    const val = doc[key];
    if (expected && typeof expected === "object" && !Array.isArray(expected) && "$nin" in expected) {
      const list = (expected as { $nin: unknown[] }).$nin;
      if (list.includes(val)) return false;
      continue;
    }
    if (val !== expected) return false;
  }
  return true;
}

function createFakeDb(seed: Record<string, Array<Record<string, unknown>>>): DbLike {
  const data: Record<string, Array<Record<string, unknown>>> = Object.fromEntries(
    Object.entries(seed).map(([name, docs]) => [name, docs.map((d) => ({ ...d }))])
  );

  const makeCollection = (name: string): CollectionLike => ({
    async countDocuments(filter = {}) {
      return (data[name] ?? []).filter((doc) => matchesFilter(doc, filter)).length;
    },
    find(filter = {}) {
      const matched = (data[name] ?? []).filter((doc) => matchesFilter(doc, filter));
      return { toArray: async () => matched.map((d) => ({ ...d })) };
    },
    async deleteMany(filter = {}) {
      const current = data[name] ?? [];
      const kept = current.filter((doc) => !matchesFilter(doc, filter));
      const deletedCount = current.length - kept.length;
      data[name] = kept;
      return { deletedCount };
    },
  });

  return {
    listCollections: () => ({
      toArray: async () => [...Object.keys(data).map((name) => ({ name })), { name: "system.indexes" }],
    }),
    collection: makeCollection,
  };
}

test("cleanDatabaseExceptAdmins refuses to run when no admin user exists", async () => {
  const db = createFakeDb({
    users: [{ _id: "u1", email: "student@example.com", role: "student" }],
    courses: [{ _id: "c1", slug: "node" }],
  });

  await assert.rejects(() => cleanDatabaseExceptAdmins(db, { confirm: true }), /no admin user found/i);
  assert.equal(await db.collection("courses").countDocuments({}), 1);
  assert.equal(await db.collection("users").countDocuments({}), 1);
});

test("cleanDatabaseExceptAdmins dry run leaves every collection untouched", async () => {
  const db = createFakeDb({
    users: [
      { _id: "admin-1", email: "whyvivekverma@gmail.com", role: "admin" },
      { _id: "stu-1", email: "student@example.com", role: "student" },
    ],
    courses: [{ _id: "c1" }, { _id: "c2" }],
    mentors: [{ _id: "m1" }],
    oauthaccounts: [{ userId: "admin-1" }, { userId: "stu-1" }],
    refreshtokens: [{ userId: "admin-1" }, { userId: "stu-1" }],
  });

  const summary = await cleanDatabaseExceptAdmins(db, { confirm: false });
  assert.equal(summary.dryRun, true);
  assert.equal(summary.collections.courses.deleted, 2);
  assert.equal(await db.collection("courses").countDocuments({}), 2);
  assert.equal(await db.collection("users").countDocuments({}), 2);
});

test("cleanDatabaseExceptAdmins deletes all non-admin data while preserving admin account, OAuth, and tokens", async () => {
  const db = createFakeDb({
    users: [
      { _id: "admin-1", email: "whyvivekverma@gmail.com", role: "admin" },
      { _id: "mentor-1", email: "mentor@example.com", role: "mentor" },
      { _id: "stu-1", email: "student@example.com", role: "student" },
    ],
    oauthaccounts: [{ _id: "o1", userId: "admin-1" }, { _id: "o2", userId: "mentor-1" }],
    refreshtokens: [{ _id: "r1", userId: "admin-1" }, { _id: "r2", userId: "stu-1" }],
    courses: [{ _id: "c1" }],
    lessons: [{ _id: "l1" }, { _id: "l2" }],
    mentors: [{ _id: "m1" }],
    mediaassets: [{ _id: "img1" }],
    adminauditlogs: [{ _id: "a1" }],
  });

  const summary = await cleanDatabaseExceptAdmins(db, { confirm: true });
  assert.equal(summary.dryRun, false);
  assert.deepEqual(summary.preservedAdmins, [{ id: "admin-1", email: "whyvivekverma@gmail.com", role: "admin" }]);
  assert.equal(summary.collections.users.after, 1);
  assert.equal(summary.collections.oauthaccounts.after, 1);
  assert.equal(summary.collections.refreshtokens.after, 1);
  assert.equal(summary.collections.courses.after, 0);
  assert.equal(summary.collections.lessons.after, 0);
  assert.equal(summary.collections.mentors.after, 0);
  assert.equal(summary.collections.mediaassets.after, 0);
  assert.equal(summary.collections.adminauditlogs.after, 0);
  assert.equal("system.indexes" in summary.collections, false);
});
