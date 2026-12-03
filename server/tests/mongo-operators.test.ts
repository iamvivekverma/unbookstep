import assert from "node:assert/strict";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import test from "node:test";

/**
 * The API runs mongoose with `sanitizeFilter` on (config/database.ts). With it on, a query operator
 * written in our own code, such as `{ createdAt: { $gt: date } }`, is rewritten into something that
 * never matches and the request fails as "not found". Developer-written operators must therefore be
 * wrapped: `{ createdAt: op({ $gt: date }) }` (see utils/mongo.ts).
 *
 * This is a cheap safety net that reads the source, so a forgotten wrapper fails the build instead of
 * quietly breaking a page. Aggregation pipelines ($match, $addFields, ...) are not sanitized and are exempt.
 */
const AGGREGATION_STAGE = /\$(match|addFields|project|group|lookup|cond|expr|facet|set)\b/;
const OPERATOR = /\{\s*\$(in|nin|gt|gte|lt|lte|ne|exists|regex|not|elemMatch|size)\b/;

const sourceFiles = (dir: string): string[] =>
  readdirSync(dir).flatMap((entry) => {
    const path = join(dir, entry);
    if (statSync(path).isDirectory()) return sourceFiles(path);
    return path.endsWith(".ts") ? [path] : [];
  });

test("every query operator written in src/ is wrapped with op()", () => {
  const offenders: string[] = [];
  for (const file of sourceFiles(join(__dirname, "..", "src"))) {
    readFileSync(file, "utf8").split("\n").forEach((line, index) => {
      if (!OPERATOR.test(line)) return;
      if (line.includes("op(") || AGGREGATION_STAGE.test(line) || line.trimStart().startsWith("//") || line.trimStart().startsWith("*")) return;
      offenders.push(`${file.split("/src/")[1]}:${index + 1}  ${line.trim()}`);
    });
  }
  assert.deepEqual(offenders, [], `Wrap these with op() from utils/mongo.ts:\n${offenders.join("\n")}`);
});
