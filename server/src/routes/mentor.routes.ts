import { Router } from "express";
import { MentorController } from "../controllers/mentor.controller.js";
import { authenticate } from "../middlewares/authenticate.js";
import { requireAdminAccess, requireRole } from "../middlewares/rbac.js";
import { UserRole } from "../models/User.model.js";
import { asyncHandler } from "../utils/async-handler.js";
import { validate } from "../middlewares/validate.js";
import { applicationIdParamsSchema, applicationListQuerySchema, mentorApplicationCodeRequestSchema, mentorApplicationSchema, mentorIdParamsSchema, mentorSlugParamsSchema, myMentorProfileUpdateSchema, rejectionSchema, suspendMentorSchema } from "../validators/mentor.validators.js";
import { requireCsrf } from "../middlewares/csrf.js";
import { adminRateLimit, otpSendIpRateLimit, otpVerifyIpRateLimit, publicWriteRateLimit } from "../middlewares/rate-limit.js";
import { z } from "zod";

const router = Router();

// Applicant self-service status and mentor profile management
router.get("/apply/my-status", authenticate, asyncHandler(MentorController.myApplicationStatus));
router.get("/mine/profile", authenticate, requireRole(UserRole.MENTOR, UserRole.ADMIN), asyncHandler(MentorController.getMyProfile));
router.patch("/mine/profile", authenticate, requireRole(UserRole.MENTOR, UserRole.ADMIN), requireCsrf, publicWriteRateLimit, validate({ body: myMentorProfileUpdateSchema }), asyncHandler(MentorController.updateMyProfile));

// Admin-only mentor review, approval, and suspension workflow
router.get("/admin/applications", authenticate, requireAdminAccess, adminRateLimit, validate({ query: applicationListQuerySchema }), asyncHandler(MentorController.listApplications));
router.post("/admin/applications/:id/approve", authenticate, requireAdminAccess, adminRateLimit, requireCsrf, validate({ params: applicationIdParamsSchema, body: z.object({ allowUnverified: z.boolean().optional() }).strict().optional() }), asyncHandler(MentorController.approveApplication));
router.post("/admin/applications/:id/reject", authenticate, requireAdminAccess, adminRateLimit, requireCsrf, validate({ params: applicationIdParamsSchema, body: rejectionSchema }), asyncHandler(MentorController.rejectApplication));
router.post("/admin/applications/:id/resend-welcome", authenticate, requireAdminAccess, adminRateLimit, requireCsrf, validate({ params: applicationIdParamsSchema }), asyncHandler(MentorController.resendWelcome));

router.get("/admin/directory", authenticate, requireAdminAccess, adminRateLimit, validate({ query: z.object({ page: z.coerce.number().int().min(1).default(1), limit: z.coerce.number().int().min(1).max(100).default(50) }).strict() }), asyncHandler(MentorController.listAdminMentors));
router.post("/admin/:id/suspend", authenticate, requireAdminAccess, adminRateLimit, requireCsrf, validate({ params: mentorIdParamsSchema, body: suspendMentorSchema }), asyncHandler(MentorController.suspendMentor));
router.post("/admin/:id/reactivate", authenticate, requireAdminAccess, adminRateLimit, requireCsrf, validate({ params: mentorIdParamsSchema }), asyncHandler(MentorController.reactivateMentor));

// Public technical mentor application, in two steps. Step 1 checks the form and emails a code to the
// applicant (nothing is saved); step 2 checks the code and only then saves the application.
router.post("/apply/code", requireCsrf, otpSendIpRateLimit, validate({ body: mentorApplicationCodeRequestSchema }), asyncHandler(MentorController.requestApplyCode));
router.post("/apply", requireCsrf, otpVerifyIpRateLimit, validate({ body: mentorApplicationSchema }), asyncHandler(MentorController.apply));

// Public mentor directory and single profile
router.get("/", validate({ query: z.object({ page: z.coerce.number().int().min(1).default(1), limit: z.coerce.number().int().min(1).max(50).default(20) }) }), asyncHandler(MentorController.listFeatured));
router.get("/:slug", validate({ params: mentorSlugParamsSchema }), asyncHandler(MentorController.getBySlug));

export default router;
