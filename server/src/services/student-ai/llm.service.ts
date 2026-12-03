import { env } from "../../config/env.js";
import { logger } from "../../config/logger.js";

export interface ChatTurn {
  role: "user" | "assistant";
  content: string;
}

export interface StreamRequest {
  system: string;
  messages: ChatTurn[];
  maxTokens: number;
  temperature: number;
}

export interface JsonRequest {
  system: string;
  user: string;
  maxTokens: number;
  temperature: number;
}

export interface LlmClient {
  /** `signal` lets the caller stop paying for an answer nobody is waiting for (the student left). */
  streamText(request: StreamRequest, onDelta: (text: string) => void, signal?: AbortSignal): Promise<string>;
  completeJson<T>(request: JsonRequest, signal?: AbortSignal): Promise<T>;
}

/**
 * How long we wait on a provider. Without these a provider that stalls would keep one of the few
 * concurrent AI slots busy for minutes, and the assistant would stop working for everyone.
 */
export interface LlmTimeouts {
  /** Waiting for the provider to start answering. */
  headersMs: number;
  /** Silence between pieces of a streamed answer. */
  idleMs: number;
  /** Hard ceiling for one whole answer, fallbacks included. */
  totalMs: number;
}

export const defaultLlmTimeouts = (): LlmTimeouts => ({
  headersMs: 20_000,
  idleMs: 20_000,
  totalMs: env.STUDENT_AI_TIMEOUT_SECONDS * 1000,
});

export class LlmTimeoutError extends Error {
  constructor(what: "start" | "stall" | "total") {
    super(
      what === "start" ? "The AI provider did not start answering in time."
        : what === "stall" ? "The AI provider stopped responding mid-answer."
          : "The AI provider took too long to answer."
    );
  }
}

/** One answer's lifetime: aborts on the caller's signal or when the hard ceiling is reached. */
class Deadline {
  private readonly controller = new AbortController();
  private readonly timer: NodeJS.Timeout;

  constructor(readonly timeouts: LlmTimeouts, external?: AbortSignal) {
    this.timer = setTimeout(() => this.controller.abort(new LlmTimeoutError("total")), timeouts.totalMs);
    if (external) {
      if (external.aborted) this.controller.abort(external.reason);
      else external.addEventListener("abort", () => this.controller.abort(external.reason), { once: true });
    }
  }

  get signal() { return this.controller.signal; }
  done() { clearTimeout(this.timer); }

  /** One provider attempt. It can time out on its own (so the next model can still be tried) and it also ends with the whole answer. */
  attempt(): AbortController {
    const attempt = new AbortController();
    if (this.signal.aborted) attempt.abort(this.signal.reason);
    else this.signal.addEventListener("abort", () => attempt.abort(this.signal.reason), { once: true });
    return attempt;
  }
}

/** fetch() that gives up if the provider does not start answering in time. */
async function fetchWithin(deadline: Deadline, url: string, init: RequestInit): Promise<{ response: Response; attempt: AbortController }> {
  const attempt = deadline.attempt();
  const startTimer = setTimeout(() => attempt.abort(new LlmTimeoutError("start")), deadline.timeouts.headersMs);
  try {
    return { response: await fetch(url, { ...init, signal: attempt.signal }), attempt };
  } finally {
    clearTimeout(startTimer);
  }
}

/** Reads the next piece of a stream, but never waits longer than the idle limit for it. */
async function readWithin(attempt: AbortController, idleMs: number, reader: ReadableStreamDefaultReader<Uint8Array>) {
  let idleTimer: NodeJS.Timeout | undefined;
  const stalled = new Promise<never>((_, reject) => {
    idleTimer = setTimeout(() => {
      const error = new LlmTimeoutError("stall");
      attempt.abort(error);
      reject(error);
    }, idleMs);
  });
  try {
    return await Promise.race([reader.read(), stalled]);
  } finally {
    clearTimeout(idleTimer);
  }
}

/** The error to surface when the whole answer was cut short: our timeout if that was the cause. */
function endedEarly(deadline: Deadline): Error {
  const reason = deadline.signal.reason;
  return reason instanceof LlmTimeoutError ? reason : new Error("The AI request was cancelled.");
}

export class LlmBusyError extends Error {
  constructor(public readonly retryAfter: number) {
    super("The AI provider is currently busy.");
  }
}

const parseRetryAfter = (response: Response, fallback = 15) => {
  const value = Number(response.headers.get("retry-after"));
  return Number.isFinite(value) && value > 0 ? Math.ceil(value) : fallback;
};

const responseMessage = async (response: Response) => {
  const text = await response.text().catch(() => "");
  try {
    const parsed = JSON.parse(text) as { error?: { message?: string }; message?: string };
    return parsed.error?.message ?? parsed.message ?? text;
  } catch {
    return text;
  }
};

function extractJson<T>(raw: string): T {
  const normalized = raw.trim().replace(/^```(?:json)?\s*/i, "").replace(/```\s*$/i, "");
  const start = normalized.indexOf("{");
  if (start < 0) throw new Error("The model did not return JSON.");
  let depth = 0;
  let quoted = false;
  let escaped = false;
  for (let index = start; index < normalized.length; index += 1) {
    const char = normalized[index];
    if (quoted) {
      if (escaped) escaped = false;
      else if (char === "\\") escaped = true;
      else if (char === '"') quoted = false;
      continue;
    }
    if (char === '"') quoted = true;
    else if (char === "{") depth += 1;
    else if (char === "}" && --depth === 0) return JSON.parse(normalized.slice(start, index + 1)) as T;
  }
  throw new Error("The model returned incomplete JSON.");
}

export class OpenAiCompatibleClient implements LlmClient {
  constructor(
    private readonly endpoint: string,
    private readonly apiKey: string,
    private readonly models: string[],
    private readonly provider: string,
    private readonly extraHeaders: Record<string, string> = {},
    private readonly timeouts: LlmTimeouts = defaultLlmTimeouts()
  ) {}

  private async request(body: Record<string, unknown>, deadline: Deadline, modelIndex = 0): Promise<{ response: Response; attempt: AbortController }> {
    const model = this.models[modelIndex];
    if (!model) throw new Error("No model has been configured.");
    let sent: { response: Response; attempt: AbortController };
    try {
      sent = await fetchWithin(deadline, this.endpoint, {
        method: "POST",
        headers: { Authorization: `Bearer ${this.apiKey}`, "Content-Type": "application/json", ...this.extraHeaders },
        body: JSON.stringify({ ...body, model }),
      });
    } catch (cause) {
      if (deadline.signal.aborted) throw endedEarly(deadline);
      if (cause instanceof LlmTimeoutError) {
        // This model never started answering. Try the next one before telling the student to wait.
        if (modelIndex + 1 < this.models.length) return this.request(body, deadline, modelIndex + 1);
        throw new LlmBusyError(15);
      }
      throw new Error(`Could not reach ${this.provider}.`);
    }
    const { response } = sent;
    if (response.ok) return sent;
    const message = await responseMessage(response);
    const lower = message.toLowerCase();
    const retryable = response.status === 429 || response.status === 413 || lower.includes("rate limit") || lower.includes("quota") || lower.includes("busy");
    const unavailable = response.status === 404 || response.status === 503 || lower.includes("not found") || lower.includes("unavailable");
    if ((retryable || unavailable) && modelIndex + 1 < this.models.length) return this.request(body, deadline, modelIndex + 1);
    if (retryable || unavailable) throw new LlmBusyError(parseRetryAfter(response));
    logger.warn({ provider: this.provider, status: response.status }, "AI provider rejected a request");
    throw new Error("The AI provider could not complete this request.");
  }

  async streamText(request: StreamRequest, onDelta: (text: string) => void, signal?: AbortSignal): Promise<string> {
    const deadline = new Deadline(this.timeouts, signal);
    try {
      const { response, attempt } = await this.request({
        messages: [{ role: "system", content: request.system }, ...request.messages],
        temperature: request.temperature,
        max_tokens: request.maxTokens,
        stream: true,
      }, deadline);
      const reader = response.body?.getReader();
      if (!reader) throw new Error("The AI provider returned an empty response.");
      const decoder = new TextDecoder();
      let buffer = "";
      let full = "";
      for (;;) {
        const { done, value } = await readWithin(attempt, this.timeouts.idleMs, reader);
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split("\n");
        buffer = lines.pop() ?? "";
        for (const line of lines) {
          const data = line.trim().replace(/^data:\s*/, "");
          if (!data || data === "[DONE]") continue;
          try {
            const delta = (JSON.parse(data) as { choices?: Array<{ delta?: { content?: string } }> }).choices?.[0]?.delta?.content;
            if (delta) {
              full += delta;
              onDelta(delta);
            }
          } catch {
            // Ignore provider keep-alive and malformed SSE frames.
          }
        }
      }
      return full;
    } catch (error) {
      if (deadline.signal.aborted) throw endedEarly(deadline);
      throw error;
    } finally {
      deadline.done();
    }
  }

  async completeJson<T>(request: JsonRequest, signal?: AbortSignal): Promise<T> {
    const deadline = new Deadline(this.timeouts, signal);
    try {
      const { response } = await this.request({
        messages: [{ role: "system", content: request.system }, { role: "user", content: request.user }],
        temperature: request.temperature,
        max_tokens: request.maxTokens,
        response_format: { type: "json_object" },
      }, deadline);
      const data = await response.json() as { choices?: Array<{ message?: { content?: string } }> };
      return extractJson<T>(data.choices?.[0]?.message?.content ?? "");
    } catch (error) {
      if (deadline.signal.aborted) throw endedEarly(deadline);
      throw error;
    } finally {
      deadline.done();
    }
  }
}

export class GeminiClient implements LlmClient {
  constructor(
    private readonly apiKey: string,
    private readonly models: string[],
    private readonly timeouts: LlmTimeouts = defaultLlmTimeouts(),
    private readonly baseUrl = "https://generativelanguage.googleapis.com/v1beta"
  ) {}

  private async generate(body: Record<string, unknown>, stream: boolean, deadline: Deadline, modelIndex = 0): Promise<{ response: Response; attempt: AbortController }> {
    const model = this.models[modelIndex];
    if (!model) throw new Error("No Gemini model has been configured.");
    const action = stream ? "streamGenerateContent?alt=sse" : "generateContent";
    let sent: { response: Response; attempt: AbortController };
    try {
      sent = await fetchWithin(deadline, `${this.baseUrl}/models/${encodeURIComponent(model)}:${action}`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-goog-api-key": this.apiKey,
        },
        body: JSON.stringify(body),
      });
    } catch (cause) {
      if (deadline.signal.aborted) throw endedEarly(deadline);
      if (cause instanceof LlmTimeoutError) {
        if (modelIndex + 1 < this.models.length) return this.generate(body, stream, deadline, modelIndex + 1);
        throw new LlmBusyError(15);
      }
      throw new Error("Could not reach the AI provider.");
    }
    const { response } = sent;
    if (response.ok) return sent;
    const message = await responseMessage(response);
    const lower = message.toLowerCase();
    if ((response.status === 429 || response.status === 503 || lower.includes("quota") || lower.includes("unavailable")) && modelIndex + 1 < this.models.length) {
      return this.generate(body, stream, deadline, modelIndex + 1);
    }
    if (response.status === 429 || response.status === 503) throw new LlmBusyError(parseRetryAfter(response));
    logger.warn({ provider: "gemini", status: response.status }, "AI provider rejected a request");
    throw new Error("The AI provider could not complete this request.");
  }

  async streamText(request: StreamRequest, onDelta: (text: string) => void, signal?: AbortSignal): Promise<string> {
    const deadline = new Deadline(this.timeouts, signal);
    try {
      const { response, attempt } = await this.generate({
        systemInstruction: { parts: [{ text: request.system }] },
        contents: request.messages.map((message) => ({ role: message.role === "assistant" ? "model" : "user", parts: [{ text: message.content }] })),
        generationConfig: { maxOutputTokens: request.maxTokens, temperature: request.temperature },
      }, true, deadline);
      const reader = response.body?.getReader();
      if (!reader) throw new Error("The AI provider returned an empty response.");
      const decoder = new TextDecoder();
      let buffer = "";
      let full = "";
      for (;;) {
        const { done, value } = await readWithin(attempt, this.timeouts.idleMs, reader);
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const frames = buffer.split("\n\n");
        buffer = frames.pop() ?? "";
        for (const frame of frames) {
          const data = frame.split("\n").find((line) => line.startsWith("data:"))?.slice(5).trim();
          if (!data) continue;
          try {
            const text = (JSON.parse(data) as { candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }> }).candidates?.[0]?.content?.parts?.map((part) => part.text ?? "").join("") ?? "";
            if (text) {
              full += text;
              onDelta(text);
            }
          } catch {
            // Ignore an incomplete provider frame.
          }
        }
      }
      return full;
    } catch (error) {
      if (deadline.signal.aborted) throw endedEarly(deadline);
      throw error;
    } finally {
      deadline.done();
    }
  }

  async completeJson<T>(request: JsonRequest, signal?: AbortSignal): Promise<T> {
    const deadline = new Deadline(this.timeouts, signal);
    try {
      const { response } = await this.generate({
        systemInstruction: { parts: [{ text: request.system }] },
        contents: [{ role: "user", parts: [{ text: request.user }] }],
        generationConfig: { responseMimeType: "application/json", maxOutputTokens: request.maxTokens, temperature: request.temperature },
      }, false, deadline);
      const data = await response.json() as { candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }> };
      return extractJson<T>(data.candidates?.[0]?.content?.parts?.map((part) => part.text ?? "").join("") ?? "");
    } catch (error) {
      if (deadline.signal.aborted) throw endedEarly(deadline);
      throw error;
    } finally {
      deadline.done();
    }
  }
}

export function getStudentLlm(): LlmClient | null {
  if (!env.STUDENT_AI_ENABLED) return null;
  const groqKey = env.GROQ_API_KEY?.trim() || process.env.GROQ_API_KEY?.trim();
  if (groqKey) {
    const models = [env.STUDENT_AI_MODEL?.trim(), env.GROQ_MODEL?.trim(), "openai/gpt-oss-20b", "qwen/qwen3-32b"].filter((value): value is string => Boolean(value));
    return new OpenAiCompatibleClient("https://api.groq.com/openai/v1/chat/completions", groqKey, [...new Set(models)], "Groq");
  }
  const openRouterKey = env.OPENROUTER_API_KEY?.trim() || process.env.OPENROUTER_API_KEY?.trim();
  if (openRouterKey) {
    const models = [env.STUDENT_AI_MODEL?.trim(), env.OPENROUTER_MODEL?.trim(), "openrouter/free"].filter((value): value is string => Boolean(value));
    return new OpenAiCompatibleClient("https://openrouter.ai/api/v1/chat/completions", openRouterKey, [...new Set(models)], "OpenRouter", { "HTTP-Referer": env.CLIENT_ORIGIN, "X-Title": "Un BookStep" });
  }
  const geminiKey = env.GEMINI_API_KEY?.trim() || process.env.GEMINI_API_KEY?.trim();
  if (geminiKey) {
    const models = [env.STUDENT_AI_MODEL?.trim(), env.GEMINI_MODEL?.trim(), "gemini-2.0-flash"].filter((value): value is string => Boolean(value));
    return new GeminiClient(geminiKey, [...new Set(models)]);
  }
  return null;
}
