import { randomBytes } from "node:crypto";
import type { Request, Response } from "express";
import { env } from "../config/env.js";
import { MentorService } from "../services/mentor.service.js";
import { OTP_LENGTH } from "../services/otp.service.js";
import { sendNoContent, sendOk } from "../utils/api-response.js";
import { ApiError } from "../utils/api-error.js";

export class MentorController {
  static async listFeatured(req: Request, res: Response): Promise<void> {
    const page = Number(req.query.page ?? 1);
    const limit = Number(req.query.limit ?? 20);
    sendOk(res, await MentorService.listFeatured(page, limit));
  }

  static async getBySlug(req: Request, res: Response): Promise<void> {
    sendOk(res, { mentor: await MentorService.getBySlug(String(req.params.slug)) });
  }

  /** Step 1 of applying: emails a code. Nothing from the form is saved yet. */
  static async requestApplyCode(req: Request, res: Response): Promise<void> {
    // A hidden field that only a bot fills in: look successful, do nothing.
    const started = req.body.website
      ? { resendAfterSeconds: env.OTP_RESEND_COOLDOWN_SECONDS, expiresInMinutes: env.OTP_TTL_MINUTES }
      : await MentorService.requestApplyCode(req.body);
    sendOk(res, { message: `We emailed a ${OTP_LENGTH}-digit code to ${req.body.email}.`, codeLength: OTP_LENGTH, ...started });
  }

  /** Step 2: the correct code saves the application. */
  static async apply(req: Request, res: Response): Promise<void> {
    if (req.body.website) {
      sendOk(res, { id: randomBytes(12).toString("hex"), message: "Technical mentor application submitted successfully." }, 201);
      return;
    }
    sendOk(res, await MentorService.apply(req.body), 201);
  }

  static async listApplications(req: Request, res: Response): Promise<void> {
    sendOk(res, await MentorService.listApplications(req.query.status as never, Number(req.query.page ?? 1), Number(req.query.limit ?? 20)));
  }

  static async approveApplication(req: Request, res: Response): Promise<void> {
    if (!req.user) throw new ApiError(401, "UNAUTHENTICATED", "Authentication is required.");
    const allowUnverified = req.body?.allowUnverified === true;
    sendOk(res, { mentor: await MentorService.approve(String(req.params.id), req.user.id, { allowUnverified }), message: "Mentor application approved." });
  }

  static async rejectApplication(req: Request, res: Response): Promise<void> {
    if (!req.user) throw new ApiError(401, "UNAUTHENTICATED", "Authentication is required.");
    const result = await MentorService.reject(String(req.params.id), req.user.id, req.body.reason);
    sendOk(res, result);
  }

  static async resendWelcome(req: Request, res: Response): Promise<void> {
    if (!req.user) throw new ApiError(401, "UNAUTHENTICATED", "Authentication is required.");
    sendOk(res, await MentorService.resendWelcomeEmail(String(req.params.id), req.user.id));
  }

  static async myApplicationStatus(req: Request, res: Response): Promise<void> {
    if (!req.user) throw new ApiError(401, "UNAUTHENTICATED", "Authentication is required.");
    sendOk(res, { application: await MentorService.getMyApplicationStatus(req.user.email) });
  }

  static async getMyProfile(req: Request, res: Response): Promise<void> {
    if (!req.user) throw new ApiError(401, "UNAUTHENTICATED", "Authentication is required.");
    sendOk(res, { profile: await MentorService.getMyProfile(req.user.id) });
  }

  static async updateMyProfile(req: Request, res: Response): Promise<void> {
    if (!req.user) throw new ApiError(401, "UNAUTHENTICATED", "Authentication is required.");
    sendOk(res, { profile: await MentorService.updateMyProfile(req.user.id, req.body, req.user.email) });
  }

  static async listAdminMentors(req: Request, res: Response): Promise<void> {
    sendOk(res, await MentorService.listAdminMentors(Number(req.query.page ?? 1), Number(req.query.limit ?? 50)));
  }

  static async suspendMentor(req: Request, res: Response): Promise<void> {
    if (!req.user) throw new ApiError(401, "UNAUTHENTICATED", "Authentication is required.");
    await MentorService.suspendMentor(String(req.params.id), req.user.id, req.body.reason);
    sendNoContent(res);
  }

  static async reactivateMentor(req: Request, res: Response): Promise<void> {
    if (!req.user) throw new ApiError(401, "UNAUTHENTICATED", "Authentication is required.");
    await MentorService.reactivateMentor(String(req.params.id), req.user.id);
    sendNoContent(res);
  }
}
