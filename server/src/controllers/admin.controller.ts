import type { Request, Response } from "express";
import { AdminService } from "../services/admin.service.js";
import { CommunityService } from "../services/community.service.js";
import { ApiError } from "../utils/api-error.js";
import { sendNoContent, sendOk } from "../utils/api-response.js";

function requireAdmin(req: Request) {
  if (!req.user) throw new ApiError(401, "UNAUTHENTICATED", "Authentication is required.");
  return req.user.id;
}

export class AdminController {
  static async dashboard(_req: Request, res: Response) { sendOk(res, await AdminService.dashboard()); }
  static async createCourse(req: Request, res: Response) { sendOk(res, { course: await AdminService.createCourse(req.body, requireAdmin(req)) }, 201); }
  static async updateCourse(req: Request, res: Response) { sendOk(res, { course: await AdminService.updateCourse(String(req.params.courseId), req.body, requireAdmin(req)) }); }
  static async archiveCourse(req: Request, res: Response) { await AdminService.archiveCourse(String(req.params.courseId), requireAdmin(req)); sendNoContent(res); }
  static async addLesson(req: Request, res: Response) { sendOk(res, { lesson: await AdminService.addLesson(String(req.params.courseId), req.body, requireAdmin(req)) }, 201); }
  static async reorderLessons(req: Request, res: Response) { sendOk(res, await AdminService.reorderLessons(String(req.params.courseId), req.body.lessonIds, requireAdmin(req))); }
  static async getLesson(req: Request, res: Response) { requireAdmin(req); sendOk(res, { lesson: await AdminService.getLesson(String(req.params.lessonId)) }); }
  static async updateLesson(req: Request, res: Response) { sendOk(res, { lesson: await AdminService.updateLesson(String(req.params.lessonId), req.body, requireAdmin(req)) }); }
  static async archiveLesson(req: Request, res: Response) { await AdminService.archiveLesson(String(req.params.lessonId), requireAdmin(req)); sendNoContent(res); }
  static async listReviews(req: Request, res: Response) {
    requireAdmin(req);
    const status = ["pending", "published", "all"].includes(String(req.query.status)) ? (String(req.query.status) as "pending" | "published" | "all") : "pending";
    sendOk(res, await CommunityService.listReviewsForAdmin(status, Number(req.query.page ?? 1), Number(req.query.limit ?? 20)));
  }
  static async moderateReview(req: Request, res: Response) {
    const adminId = requireAdmin(req);
    await CommunityService.moderateReview(String(req.params.reviewId), Boolean(req.body.isPublished));
    await AdminService.audit(adminId, req.body.isPublished ? "review.published" : "review.unpublished", "Review", req.params.reviewId, "Changed review visibility");
    sendNoContent(res);
  }
  static async deleteReview(req: Request, res: Response) {
    const adminId = requireAdmin(req);
    await CommunityService.deleteReview(String(req.params.reviewId));
    await AdminService.audit(adminId, "review.deleted", "Review", req.params.reviewId, "Deleted a review");
    sendNoContent(res);
  }
  static async deletePost(req: Request, res: Response) {
    const adminId = requireAdmin(req);
    await CommunityService.deletePost(String(req.params.postId), adminId, true);
    await AdminService.audit(adminId, "post.deleted", "Post", req.params.postId, "Deleted a community post");
    sendNoContent(res);
  }
  static async deleteReply(req: Request, res: Response) {
    const adminId = requireAdmin(req);
    await CommunityService.deleteReply(String(req.params.replyId), adminId, true);
    await AdminService.audit(adminId, "reply.deleted", "Reply", req.params.replyId, "Deleted a community reply");
    sendNoContent(res);
  }
  static async moderatePost(req: Request, res: Response) {
    const adminId = requireAdmin(req);
    await CommunityService.moderatePost(String(req.params.postId), req.body);
    await AdminService.audit(adminId, "post.moderated", "Post", req.params.postId, "Changed pin/lock state of a post");
    sendNoContent(res);
  }
}
