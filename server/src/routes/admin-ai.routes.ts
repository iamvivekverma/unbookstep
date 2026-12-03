import { Router } from "express";
import { AdminAiController } from "../controllers/admin-ai.controller.js";
import { authenticate } from "../middlewares/authenticate.js";
import { requireCsrf } from "../middlewares/csrf.js";
import { aiRateLimit, adminRateLimit, publicWriteRateLimit } from "../middlewares/rate-limit.js";
import { requireAdminAccess } from "../middlewares/rbac.js";
import { asyncHandler } from "../utils/async-handler.js";
import { validate } from "../middlewares/validate.js";
import { adminAiChatSchema, adminAiContextSchema, adminAiDraftQuerySchema, adminAiDraftUpdateSchema, adminAiIdParamsSchema } from "../validators/admin-ai.validators.js";

const router = Router();
router.use(authenticate, requireAdminAccess, adminRateLimit);
router.get("/context", validate({ query: adminAiContextSchema }), asyncHandler(AdminAiController.context));
router.get("/conversations", asyncHandler(AdminAiController.conversations));
router.get("/conversations/:id", validate({ params: adminAiIdParamsSchema }), asyncHandler(AdminAiController.conversation));
router.delete("/conversations/:id", requireCsrf, publicWriteRateLimit, validate({ params: adminAiIdParamsSchema }), asyncHandler(AdminAiController.deleteConversation));
router.get("/drafts", validate({ query: adminAiDraftQuerySchema }), asyncHandler(AdminAiController.drafts));
router.get("/drafts/:id", validate({ params: adminAiIdParamsSchema }), asyncHandler(AdminAiController.draft));
router.patch("/drafts/:id", requireCsrf, publicWriteRateLimit, validate({ params: adminAiIdParamsSchema, body: adminAiDraftUpdateSchema }), asyncHandler(AdminAiController.updateDraft));
router.delete("/drafts/:id", requireCsrf, publicWriteRateLimit, validate({ params: adminAiIdParamsSchema }), asyncHandler(AdminAiController.deleteDraft));
router.post("/drafts/:id/publish", requireCsrf, aiRateLimit, validate({ params: adminAiIdParamsSchema }), asyncHandler(AdminAiController.publish));
router.get("/scene-deck/:id", validate({ params: adminAiIdParamsSchema }), asyncHandler(AdminAiController.sceneDeck));
router.post("/chat", requireCsrf, aiRateLimit, validate({ body: adminAiChatSchema }), asyncHandler(AdminAiController.chat));

export default router;
