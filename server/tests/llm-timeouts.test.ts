import assert from "node:assert/strict";
import { createServer, type IncomingMessage, type Server, type ServerResponse } from "node:http";
import type { AddressInfo } from "node:net";
import { after, test } from "node:test";

process.env.NODE_ENV = "test";
process.env.MONGODB_URI ??= "mongodb://127.0.0.1:27017/unused";

type Handler = (body: { model?: string }, req: IncomingMessage, res: ServerResponse) => void;
const servers: Server[] = [];

/** A fake AI provider on localhost, so these tests never touch a real one. */
async function provider(handler: Handler) {
  const server = createServer((req, res) => {
    let raw = "";
    req.on("data", (chunk) => (raw += chunk));
    req.on("end", () => handler(raw ? JSON.parse(raw) : {}, req, res));
  });
  servers.push(server);
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  return `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
}

after(async () => {
  for (const server of servers) {
    server.closeAllConnections();
    await new Promise((resolve) => server.close(resolve));
  }
});

const fast = { headersMs: 80, idleMs: 80, totalMs: 1500 };
const chunk = (text: string) => `data: ${JSON.stringify({ choices: [{ delta: { content: text } }] })}\n\n`;
const request = { system: "s", messages: [{ role: "user" as const, content: "hi" }], maxTokens: 50, temperature: 0 };
const jsonRequest = { system: "s", user: "hi", maxTokens: 50, temperature: 0 };

async function timed<T>(run: () => Promise<T>) {
  const started = Date.now();
  try {
    return { elapsed: Date.now() - started, value: await run(), error: undefined as unknown };
  } catch (error) {
    return { elapsed: Date.now() - started, value: undefined, error };
  }
}

test("a provider that never starts answering is given up on quickly", async () => {
  const { OpenAiCompatibleClient, LlmBusyError } = await import("../src/services/student-ai/llm.service.js");
  const url = await provider(() => undefined); // accepts the request and goes silent
  const client = new OpenAiCompatibleClient(url, "key", ["only-model"], "Test", {}, fast);
  const result = await timed(() => client.completeJson(jsonRequest));
  assert.ok(result.error instanceof LlmBusyError, "the student is told to retry shortly");
  assert.ok(result.elapsed < 800, `gave up after ${result.elapsed}ms`);
});

test("when the first model never starts, the next model answers", async () => {
  const { OpenAiCompatibleClient } = await import("../src/services/student-ai/llm.service.js");
  const url = await provider((body, _req, res) => {
    if (body.model === "stuck") return; // silent
    res.setHeader("content-type", "application/json");
    res.end(JSON.stringify({ choices: [{ message: { content: '{"answer":42}' } }] }));
  });
  const client = new OpenAiCompatibleClient(url, "key", ["stuck", "working"], "Test", {}, fast);
  const result = await timed(() => client.completeJson<{ answer: number }>(jsonRequest));
  assert.deepEqual(result.value, { answer: 42 });
  assert.ok(result.elapsed < 800);
});

test("an answer that stalls halfway is cut off, keeping what was already streamed", async () => {
  const { OpenAiCompatibleClient, LlmTimeoutError } = await import("../src/services/student-ai/llm.service.js");
  const url = await provider((_body, _req, res) => {
    res.writeHead(200, { "content-type": "text/event-stream" });
    res.write(chunk("Hel")); // ...and then nothing
  });
  const client = new OpenAiCompatibleClient(url, "key", ["m"], "Test", {}, fast);
  const seen: string[] = [];
  const result = await timed(() => client.streamText(request, (text) => seen.push(text)));
  assert.ok(result.error instanceof LlmTimeoutError);
  assert.deepEqual(seen, ["Hel"]);
  assert.ok(result.elapsed < 800);
});

test("an answer that keeps trickling forever still hits the hard ceiling", async () => {
  const { OpenAiCompatibleClient, LlmTimeoutError } = await import("../src/services/student-ai/llm.service.js");
  const url = await provider((_body, _req, res) => {
    res.writeHead(200, { "content-type": "text/event-stream" });
    const timer = setInterval(() => res.write(chunk(".")), 25);
    res.on("close", () => clearInterval(timer));
  });
  const client = new OpenAiCompatibleClient(url, "key", ["m"], "Test", {}, { headersMs: 500, idleMs: 500, totalMs: 300 });
  const result = await timed(() => client.streamText(request, () => undefined));
  assert.ok(result.error instanceof LlmTimeoutError);
  assert.ok(result.elapsed < 900, `stopped after ${result.elapsed}ms`);
});

test("when the student leaves, the provider call is cancelled and the connection closes", async () => {
  const { OpenAiCompatibleClient } = await import("../src/services/student-ai/llm.service.js");
  let providerSawDisconnect: () => void;
  const disconnected = new Promise<void>((resolve) => (providerSawDisconnect = resolve));
  const url = await provider((_body, _req, res) => {
    res.writeHead(200, { "content-type": "text/event-stream" });
    res.write(chunk("Hi"));
    res.on("close", () => providerSawDisconnect());
  });
  const client = new OpenAiCompatibleClient(url, "key", ["m"], "Test", {}, { headersMs: 2000, idleMs: 2000, totalMs: 5000 });
  const controller = new AbortController();
  setTimeout(() => controller.abort(), 80);
  const result = await timed(() => client.streamText(request, () => undefined, controller.signal));
  assert.ok(result.error, "the call ends with an error");
  assert.ok(result.elapsed < 1000, `cancelled after ${result.elapsed}ms`);
  await Promise.race([disconnected, new Promise((_, reject) => setTimeout(() => reject(new Error("provider connection stayed open")), 1000))]);
});

test("a normal streamed answer still comes through whole", async () => {
  const { OpenAiCompatibleClient } = await import("../src/services/student-ai/llm.service.js");
  const url = await provider((_body, _req, res) => {
    res.writeHead(200, { "content-type": "text/event-stream" });
    res.write(chunk("Hello "));
    setTimeout(() => { res.write(chunk("world")); res.end("data: [DONE]\n\n"); }, 30);
  });
  const client = new OpenAiCompatibleClient(url, "key", ["m"], "Test", {}, fast);
  const seen: string[] = [];
  const result = await timed(() => client.streamText(request, (text) => seen.push(text)));
  assert.equal(result.value, "Hello world");
  assert.deepEqual(seen, ["Hello ", "world"]);
});

test("Gemini gets the same protection", async () => {
  const { GeminiClient, LlmBusyError } = await import("../src/services/student-ai/llm.service.js");
  const url = await provider(() => undefined);
  const client = new GeminiClient("key", ["gemini-test"], fast, url);
  const result = await timed(() => client.completeJson(jsonRequest));
  assert.ok(result.error instanceof LlmBusyError);
  assert.ok(result.elapsed < 800);
});
