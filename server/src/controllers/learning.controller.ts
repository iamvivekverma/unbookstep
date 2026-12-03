import type { Request, Response } from "express";
import { LearningService } from "../services/learning.service.js";
import { sendNoContent, sendOk } from "../utils/api-response.js";
import { ApiError } from "../utils/api-error.js";

export class LearningController {
  static async setLessonProgress(req: Request, res: Response) {
    if (!req.user) throw new ApiError(401, "UNAUTHENTICATED", "Authentication is required.");
    await LearningService.setLessonProgress(req.user.id, String(req.params.lessonId), req.body.isCompleted);
    sendNoContent(res);
  }
  static async setSyllabusProgress(req: Request, res: Response) {
    if (!req.user) throw new ApiError(401, "UNAUTHENTICATED", "Authentication is required.");
    await LearningService.setSyllabusProgress(req.user.id, String(req.params.courseId), req.body.keys, req.body.isCompleted);
    sendNoContent(res);
  }
  static async courseProgress(req: Request, res: Response) {
    if (!req.user) throw new ApiError(401, "UNAUTHENTICATED", "Authentication is required.");
    sendOk(res, await LearningService.courseProgress(req.user.id, String(req.params.courseId)));
  }
  static async resume(req: Request, res: Response) {
    if (!req.user) throw new ApiError(401, "UNAUTHENTICATED", "Authentication is required.");
    sendOk(res, { items: await LearningService.resume(req.user.id) });
  }
}
