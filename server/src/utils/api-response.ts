import type { Response } from "express";

export function sendOk<T>(res: Response, data: T, status = 200): Response {
  return res.status(status).json({ ok: true, data });
}

export function sendNoContent(res: Response): Response {
  return res.status(204).send();
}
