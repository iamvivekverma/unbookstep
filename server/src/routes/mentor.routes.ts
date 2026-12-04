import { Router } from "express";
import { MentorController } from "../controllers/mentor.controller.js";
import { authenticate } from "../middlewares/authenticate.js";
import { requireAdminAccess } from "../middlewares/rbac.js";
import { asyncHandler } from "../utils/async-handler.js";
import { validate } from "../middlewares/validate.js";
import { applicationIdParamsSchema, applicationListQuerySchema, mentorApplicationCodeRequestSchema, mentorApplicationSchema, mentorSlugParamsSchema, rejectionSchema } from "../validators/mentor.validators.js";
import { requireCsrf } from "../middlewares/csrf.js";
import { adminRateLimit, otpSendIpRateLimit, otpVerifyIpRateLimit } from "../middlewares/rate-limit.js";
import { z } from "zod";

const router = Router();

// Public mentor directory and single profile
router.get("/", validate({ query: z.object({ page: z.coerce.number().int().min(1).default(1), limit: z.coerce.number().int().min(1).max(50).default(20) }) }), asyncHandler(MentorController.listFeatured));
router.get("/:slug", validate({ params: mentorSlugParamsSchema }), asyncHandler(MentorController.getBySlug));

// Public technical mentor application, in two steps. Step 1 checks the form and emails a code to the
// applicant (nothing is saved); step 2 checks the code and only then saves the application.
router.post("/apply/code", requireCsrf, otpSendIpRateLimit, validate({ body: mentorApplicationCodeRequestSchema }), asyncHandler(MentorController.requestApplyCode));
router.post("/apply", requireCsrf, otpVerifyIpRateLimit, validate({ body: mentorApplicationSchema }), asyncHandler(MentorController.apply));

// Admin-only mentor review & approval workflow
router.get("/admin/applications", authenticate, requireAdminAccess, adminRateLimit, validate({ query: applicationListQuerySchema }), asyncHandler(MentorController.listApplications));
router.post("/admin/applications/:id/approve", authenticate, requireAdminAccess, adminRateLimit, requireCsrf, validate({ params: applicationIdParamsSchema, body: z.object({ allowUnverified: z.boolean().optional() }).strict().optional() }), asyncHandler(MentorController.approveApplication));
router.post("/admin/applications/:id/reject", authenticate, requireAdminAccess, adminRateLimit, requireCsrf, validate({ params: applicationIdParamsSchema, body: rejectionSchema }), asyncHandler(MentorController.rejectApplication));

export default router;
