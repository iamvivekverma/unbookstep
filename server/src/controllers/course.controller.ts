import type { Request, Response } from "express";
import { CourseService } from "../services/course.service.js";
import { sendNoContent, sendOk } from "../utils/api-response.js";
import { ApiError } from "../utils/api-error.js";

export class CourseController {
  static async list(req: Request, res: Response): Promise<void> {
    sendOk(res, await CourseService.list(req.query as never));
  }

  static async listMine(req: Request, res: Response): Promise<void> {
    if (!req.user) throw new ApiError(401, "UNAUTHENTICATED", "Authentication is required.");
    sendOk(res, await CourseService.listMine(req.user));
  }

  static async getOwnLesson(req: Request, res: Response): Promise<void> {
    if (!req.user) throw new ApiError(401, "UNAUTHENTICATED", "Authentication is required.");
    sendOk(res, { lesson: await CourseService.getOwnLesson(String(req.params.courseId), String(req.params.lessonId), req.user) });
  }

  static async createStudio(req: Request, res: Response): Promise<void> {
    if (!req.user) throw new ApiError(401, "UNAUTHENTICATED", "Authentication is required.");
    sendOk(res, { course: await CourseService.createForStudio(req.body, req.user) }, 201);
  }

  static async updateStudio(req: Request, res: Response): Promise<void> {
    if (!req.user) throw new ApiError(401, "UNAUTHENTICATED", "Authentication is required.");
    sendOk(res, { course: await CourseService.updateByIdForStudio(String(req.params.courseId), req.body, req.user) });
  }

  static async submitReviewStudio(req: Request, res: Response): Promise<void> {
    if (!req.user) throw new ApiError(401, "UNAUTHENTICATED", "Authentication is required.");
    sendOk(res, { course: await CourseService.submitForReview(String(req.params.courseId), req.user) });
  }

  static async restoreStudio(req: Request, res: Response): Promise<void> {
    if (!req.user) throw new ApiError(401, "UNAUTHENTICATED", "Authentication is required.");
    sendOk(res, { course: await CourseService.restore({ courseId: String(req.params.courseId) }, req.user) });
  }

  static async archiveStudio(req: Request, res: Response): Promise<void> {
    if (!req.user) throw new ApiError(401, "UNAUTHENTICATED", "Authentication is required.");
    await CourseService.archive({ courseId: String(req.params.courseId) }, req.user);
    sendNoContent(res);
  }

  static async addLessonStudio(req: Request, res: Response): Promise<void> {
    if (!req.user) throw new ApiError(401, "UNAUTHENTICATED", "Authentication is required.");
    sendOk(res, { lesson: await CourseService.addLessonForStudio(String(req.params.courseId), req.body, req.user) }, 201);
  }

  static async updateLessonStudio(req: Request, res: Response): Promise<void> {
    if (!req.user) throw new ApiError(401, "UNAUTHENTICATED", "Authentication is required.");
    sendOk(res, { lesson: await CourseService.updateLessonForStudio(String(req.params.courseId), String(req.params.lessonId), req.body, req.user) });
  }

  static async reorderLessonsStudio(req: Request, res: Response): Promise<void> {
    if (!req.user) throw new ApiError(401, "UNAUTHENTICATED", "Authentication is required.");
    sendOk(res, await CourseService.reorderLessonsForStudio(String(req.params.courseId), req.body.lessonIds, req.user));
  }

  static async archiveLessonStudio(req: Request, res: Response): Promise<void> {
    if (!req.user) throw new ApiError(401, "UNAUTHENTICATED", "Authentication is required.");
    await CourseService.archiveLesson({ courseId: String(req.params.courseId) }, String(req.params.lessonId), req.user);
    sendNoContent(res);
  }

  static async getBySlug(req: Request, res: Response): Promise<void> {
    sendOk(res, { course: await CourseService.getPublicBySlug(String(req.params.slug)) });
  }

  /** The course and its lessons without their text: the sidebar and the course overview. */
  static async outline(req: Request, res: Response): Promise<void> {
    sendOk(res, await CourseService.getOutline(String(req.params.slug)));
  }

  /** One lesson with its text and the lessons either side of it. */
  static async lesson(req: Request, res: Response): Promise<void> {
    sendOk(res, await CourseService.getLesson(String(req.params.slug), String(req.params.lessonRef)));
  }

  static async create(req: Request, res: Response): Promise<void> {
    if (!req.user) throw new ApiError(401, "UNAUTHENTICATED", "Authentication is required.");
    sendOk(res, { course: await CourseService.create(req.body, req.user) }, 201);
  }

  static async update(req: Request, res: Response): Promise<void> {
    if (!req.user) throw new ApiError(401, "UNAUTHENTICATED", "Authentication is required.");
    sendOk(res, { course: await CourseService.update(String(req.params.slug), req.body, req.user) });
  }

  static async archive(req: Request, res: Response): Promise<void> {
    if (!req.user) throw new ApiError(401, "UNAUTHENTICATED", "Authentication is required.");
    await CourseService.archive({ slug: String(req.params.slug) }, req.user);
    sendNoContent(res);
  }

  static async addLesson(req: Request, res: Response): Promise<void> {
    if (!req.user) throw new ApiError(401, "UNAUTHENTICATED", "Authentication is required.");
    sendOk(res, { lesson: await CourseService.addLesson(String(req.params.slug), req.body, req.user) }, 201);
  }

  static async updateLesson(req: Request, res: Response): Promise<void> {
    if (!req.user) throw new ApiError(401, "UNAUTHENTICATED", "Authentication is required.");
    sendOk(res, { lesson: await CourseService.updateLesson(String(req.params.slug), String(req.params.lessonId), req.body, req.user) });
  }

  static async archiveLesson(req: Request, res: Response): Promise<void> {
    if (!req.user) throw new ApiError(401, "UNAUTHENTICATED", "Authentication is required.");
    await CourseService.archiveLesson({ slug: String(req.params.slug) }, String(req.params.lessonId), req.user);
    sendNoContent(res);
  }

  static async reorderLessons(req: Request, res: Response): Promise<void> {
    if (!req.user) throw new ApiError(401, "UNAUTHENTICATED", "Authentication is required.");
    sendOk(res, await CourseService.reorderLessons(String(req.params.slug), req.body.lessonIds, req.user));
  }

  static async notes(req: Request, res: Response): Promise<void> {
    sendOk(res, await CourseService.getPublicLessonNotes(String(req.params.slug), String(req.params.lessonId)));
  }
}
