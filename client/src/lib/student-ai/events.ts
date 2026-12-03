export type Source = { order: number; title: string; heading?: string; excerpt?: string };
export type Usage = { used: number; limit: number; remaining: number; resetsAt?: string; resetsInMinutes?: number };
export type StudentEvent =
  | { t: "meta"; messageId?: string }
  | { t: "text"; delta: string }
  | { t: "sources"; sources: Source[] }
  | { t: "usage"; usage: Usage }
  | { t: "saved"; id: string; usage: Usage }
  | { t: "error"; message: string; code?: string; retryAfter?: number }
  | { t: "done" };
