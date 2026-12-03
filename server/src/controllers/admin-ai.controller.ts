import type { Request, Response } from "express";
import { AdminAiService } from "../services/admin-ai.service.js";
import { ApiError } from "../utils/api-error.js";
import { sendNoContent, sendOk } from "../utils/api-response.js";

const requireAdmin = (req: Request) => {
  if (!req.user) throw new ApiError(401, "UNAUTHENTICATED", "Authentication is required.");
  return req.user.id;
};

export class AdminAiController {
  static async context(_req: Request, res: Response) { sendOk(res, { courses: await AdminAiService.courseOptions() }); }
  static async conversations(req: Request, res: Response) { sendOk(res, { conversations: await AdminAiService.conversations(requireAdmin(req)) }); }
  static async conversation(req: Request, res: Response) { sendOk(res, { messages: await AdminAiService.conversation(requireAdmin(req), String(req.params.id)) }); }
  static async deleteConversation(req: Request, res: Response) { await AdminAiService.deleteConversation(requireAdmin(req), String(req.params.id)); sendNoContent(res); }
  static async drafts(req: Request, res: Response) { sendOk(res, { drafts: await AdminAiService.drafts(requireAdmin(req), req.query as never) }); }
  static async draft(req: Request, res: Response) { sendOk(res, { draft: await AdminAiService.draft(requireAdmin(req), String(req.params.id)) }); }
  static async updateDraft(req: Request, res: Response) { sendOk(res, await AdminAiService.updateDraft(requireAdmin(req), String(req.params.id), req.body)); }
  static async deleteDraft(req: Request, res: Response) { await AdminAiService.deleteDraft(requireAdmin(req), String(req.params.id)); sendNoContent(res); }
  static async publish(req: Request, res: Response) { sendOk(res, await AdminAiService.publish(requireAdmin(req), String(req.params.id))); }

  static async sceneDeck(req: Request, res: Response) {
    const deck = await AdminAiService.deckHtml(requireAdmin(req), String(req.params.id));
    const preview = req.query.preview === "1";
    const filename = deck.title.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/(^-|-$)/g, "") || "scene-deck";
    res.status(200).set({
      "Content-Type": "text/html; charset=utf-8",
      "Cache-Control": "private, no-store",
      "Content-Security-Policy": "default-src 'none'; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'",
      "X-Content-Type-Options": "nosniff",
      ...(preview ? {} : { "Content-Disposition": `attachment; filename=\"${filename}.html\"` }),
    }).send(deck.html);
  }

  static async chat(req: Request, res: Response) {
    const adminId = requireAdmin(req);
    res.status(200).set({ "Content-Type": "application/x-ndjson; charset=utf-8", "Cache-Control": "no-store, no-transform", "X-Accel-Buffering": "no" });
    const emit = (event: Record<string, unknown>) => {
      if (!res.writableEnded && !res.destroyed) res.write(`${JSON.stringify(event)}\n`);
    };
    try {
      await AdminAiService.chat(adminId, {
        message: req.body.message,
        conversationId: req.body.conversationId,
        context: req.body.context ? { courseId: req.body.context.courseId, lessonId: req.body.context.videoId } : undefined,
        intent: req.body.intent,
      }, emit);
    } catch (error) {
      const message = error instanceof ApiError ? error.message : "The assistant could not complete that request. Please try again.";
      emit({ t: "error", message });
      emit({ t: "done" });
    } finally {
      if (!res.writableEnded) res.end();
    }
  }
}
