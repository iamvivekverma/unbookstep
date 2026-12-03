import type { Request, Response } from "express";
import { ApiError } from "../utils/api-error.js";
import { sendNoContent, sendOk } from "../utils/api-response.js";
import { StudentAiService } from "../services/student-ai.service.js";

const requireUser = (req: Request) => {
  if (!req.user) throw new ApiError(401, "UNAUTHENTICATED", "Authentication is required.");
  return req.user;
};

export class StudentAiController {
  static async thread(req: Request, res: Response) {
    const user = requireUser(req);
    const result = await StudentAiService.thread(user.id, String(req.query.lessonId));
    sendOk(res, { enabled: result.enabled, messages: result.messages, usage: result.usage });
  }

  static async clearThread(req: Request, res: Response) {
    const user = requireUser(req);
    await StudentAiService.clearThread(user.id, String(req.query.lessonId));
    sendNoContent(res);
  }

  static async notes(req: Request, res: Response) {
    const user = requireUser(req);
    sendOk(res, await StudentAiService.notes(user.id, String(req.query.lessonId)));
  }

  static async saveNotes(req: Request, res: Response) {
    const user = requireUser(req);
    await StudentAiService.saveNotes(user.id, req.body.lessonId, req.body.body);
    sendNoContent(res);
  }

  static async appendNote(req: Request, res: Response) {
    const user = requireUser(req);
    await StudentAiService.appendNote(user.id, req.body.lessonId, req.body.append);
    sendNoContent(res);
  }

  static async chat(req: Request, res: Response) {
    const user = requireUser(req);
    // Fail before committing a streaming response whenever the request is not
    // currently eligible to use the assistant.
    await StudentAiService.assertChatAllowed(user.id, req.body.lessonId);
    // A student who closes the tab must stop the provider call and free the slot. This has to be
    // the RESPONSE's close event: on modern Node the request's "close" fires as soon as its body has
    // been read (before this code even runs), so it never signals a real disconnect.
    const ac = new AbortController();
    res.on("close", () => {
      if (!res.writableFinished) ac.abort();
    });

    res.status(200).set({ "Content-Type": "application/x-ndjson; charset=utf-8", "Cache-Control": "no-store, no-transform", "X-Accel-Buffering": "no" });
    const emit = (event: Record<string, unknown>) => res.write(`${JSON.stringify(event)}\n`);
    try {
      await StudentAiService.chat(user.id, req.body.lessonId, req.body.message, req.body.mode, emit, ac.signal);
    } catch (error: any) {
      if (error?.name === "AbortError" || ac.signal.aborted) return;
      const apiError = error instanceof ApiError ? error : null;
      emit({ t: "error", message: apiError?.message ?? "I couldn't answer that just now. Please try again.", ...(apiError ? { code: apiError.code } : {}) });
    } finally {
      if (!ac.signal.aborted) {
        emit({ t: "done" });
      }
      res.end();
    }
  }

  static async feedback(req: Request, res: Response) {
    const user = requireUser(req);
    await StudentAiService.feedback(user.id, req.body.messageId, req.body.rating, req.body.reason);
    sendNoContent(res);
  }

  static async quiz(req: Request, res: Response) {
    const user = requireUser(req);
    sendOk(res, await StudentAiService.quiz(user.id, req.body.lessonId));
  }

  static async submitQuiz(req: Request, res: Response) {
    const user = requireUser(req);
    sendOk(res, await StudentAiService.submitQuiz(user.id, req.body.lessonId, req.body.answers));
  }
}
