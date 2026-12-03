import type { Request, Response } from "express";
import { CommunityService } from "../services/community.service.js";
import { sendNoContent, sendOk } from "../utils/api-response.js";
import { ApiError } from "../utils/api-error.js";

export class CommunityController {
  static async listPosts(req: Request, res: Response) { sendOk(res, await CommunityService.listPosts(req.query as never)); }
  static async getPost(req: Request, res: Response) { sendOk(res, { post: await CommunityService.getPost(String(req.params.postId)) }); }
  static async createPost(req: Request, res: Response) {
    if (!req.user) throw new ApiError(401, "UNAUTHENTICATED", "Authentication is required.");
    sendOk(res, { post: await CommunityService.createPost(req.body, req.user.id) }, 201);
  }
  static async createReply(req: Request, res: Response) {
    if (!req.user) throw new ApiError(401, "UNAUTHENTICATED", "Authentication is required.");
    sendOk(res, { post: await CommunityService.createReply(String(req.params.postId), req.body.body, req.user.id) }, 201);
  }
  static async acceptReply(req: Request, res: Response) {
    if (!req.user) throw new ApiError(401, "UNAUTHENTICATED", "Authentication is required.");
    sendOk(res, { post: await CommunityService.acceptReply(String(req.params.replyId), req.user.id) });
  }
  static async listReviews(req: Request, res: Response) { sendOk(res, await CommunityService.listReviews(Number(req.query.page ?? 1), Number(req.query.limit ?? 20))); }
  static async createReview(req: Request, res: Response) {
    if (!req.user) throw new ApiError(401, "UNAUTHENTICATED", "Authentication is required.");
    sendOk(res, { review: await CommunityService.createReview(req.body.body, req.user.id, req.body.role) }, 201);
  }
  static async profile(req: Request, res: Response) {
    if (!req.user) throw new ApiError(401, "UNAUTHENTICATED", "Authentication is required.");
    sendOk(res, await CommunityService.profile(req.user.id));
  }
  static async deletePost(req: Request, res: Response) {
    if (!req.user) throw new ApiError(401, "UNAUTHENTICATED", "Authentication is required.");
    await CommunityService.deletePost(String(req.params.postId), req.user.id, req.user.role === "admin");
    sendNoContent(res);
  }
  static async deleteReply(req: Request, res: Response) {
    if (!req.user) throw new ApiError(401, "UNAUTHENTICATED", "Authentication is required.");
    await CommunityService.deleteReply(String(req.params.replyId), req.user.id, req.user.role === "admin");
    sendNoContent(res);
  }
  static noContent(_req: Request, res: Response) { sendNoContent(res); }
}
