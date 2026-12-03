import assert from "node:assert/strict";
import test from "node:test";
import { Writable } from "node:stream";

process.env.NODE_ENV = "test";
process.env.MONGODB_URI ??= "mongodb://127.0.0.1:27017/unused";

test("session cookies, the CSRF header and bearer tokens never reach the logs", async () => {
  const { default: express } = await import("express");
  const { default: pinoHttp } = await import("pino-http");
  const { default: request } = await import("supertest");
  const { createLogger } = await import("../src/config/logger.js");

  let output = "";
  const sink = new Writable({ write(chunk, _encoding, done) { output += chunk.toString(); done(); } });

  const app = express();
  app.use(pinoHttp({ logger: createLogger(sink, "info") }));
  app.post("/login", (_req, res) => {
    // What the real login does: the tokens travel back in Set-Cookie.
    res.cookie("accessToken", "SECRET-ACCESS-JWT", { httpOnly: true });
    res.cookie("refreshToken", "SECRET-REFRESH-TOKEN", { httpOnly: true });
    res.json({ ok: true });
  });

  await request(app)
    .post("/login")
    .set("Cookie", "refreshToken=INCOMING-REFRESH")
    .set("X-CSRF-Token", "CSRF-VALUE")
    .set("Authorization", "Bearer BEARER-VALUE")
    .expect(200);
  await new Promise((resolve) => setTimeout(resolve, 50));

  assert.ok(output.includes("request completed"), "the request itself must still be logged");
  for (const secret of ["SECRET-ACCESS-JWT", "SECRET-REFRESH-TOKEN", "INCOMING-REFRESH", "CSRF-VALUE", "BEARER-VALUE"]) {
    assert.ok(!output.includes(secret), `${secret} leaked into the log`);
  }
});
