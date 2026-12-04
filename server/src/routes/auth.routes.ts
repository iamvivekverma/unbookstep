import { Router } from "express";
import { AuthController } from "../controllers/auth.controller.js";
import { authenticate, optionalAuthenticate } from "../middlewares/authenticate.js";
import { requireCsrf } from "../middlewares/csrf.js";
import { authIpRateLimit, authRateLimit, createRateLimit, otpSendIpRateLimit, otpVerifyIpRateLimit } from "../middlewares/rate-limit.js";
import { validate } from "../middlewares/validate.js";
import { asyncHandler } from "../utils/async-handler.js";
import { deleteAccountSchema, emailSchema, loginSchema, registerSchema, registerVerifySchema, resetPasswordSchema } from "../validators/auth.validators.js";
import { z } from "zod";

const router = Router();

router.get("/csrf", AuthController.csrf);
router.get("/providers", AuthController.getProviders);
router.get("/session", optionalAuthenticate, asyncHandler(AuthController.getSession));
// Sign-up is two steps. Step 1 emails a code and stores nothing about the person; step 2 checks the
// code and only then creates the account. Resending a code is the same call as step 1.
router.post("/register", requireCsrf, otpSendIpRateLimit, validate({ body: registerSchema }), asyncHandler(AuthController.register));
router.post("/register/verify", requireCsrf, otpVerifyIpRateLimit, validate({ body: registerVerifySchema }), asyncHandler(AuthController.verifyRegistration));
router.post("/login", requireCsrf, authIpRateLimit, authRateLimit, validate({ body: loginSchema }), asyncHandler(AuthController.login));
router.post("/refresh", requireCsrf, createRateLimit({ windowMs: 60_000, limit: 30 }), asyncHandler(AuthController.refreshToken));
router.post("/logout", requireCsrf, asyncHandler(AuthController.logout));
router.get("/me", authenticate, asyncHandler(AuthController.getMe));
router.get("/admin-gate", createRateLimit({ windowMs: 60_000, limit: 60 }, "rl:admin-gate:"), asyncHandler(AuthController.checkAdminGate));
router.post("/forgot-password", requireCsrf, authIpRateLimit, authRateLimit, validate({ body: emailSchema }), asyncHandler(AuthController.forgotPassword));
router.post("/reset-password", requireCsrf, authIpRateLimit, authRateLimit, validate({ body: resetPasswordSchema }), asyncHandler(AuthController.resetPassword));
router.get("/oauth/:provider", validate({ params: z.object({ provider: z.enum(["google", "apple"]) }) }), asyncHandler(AuthController.beginOAuth));
router.get("/oauth/:provider/callback", validate({ params: z.object({ provider: z.enum(["google", "apple"]) }) }), asyncHandler(AuthController.finishOAuth));
router.post("/oauth/:provider/callback", validate({ params: z.object({ provider: z.enum(["google", "apple"]) }) }), asyncHandler(AuthController.finishOAuth));
router.delete("/oauth/:provider", authenticate, requireCsrf, validate({ params: z.object({ provider: z.enum(["google", "apple"]) }) }), asyncHandler(AuthController.unlinkOAuth));
router.get("/data-export", authenticate, createRateLimit({ windowMs: 60_000, limit: 5 }), asyncHandler(AuthController.exportData));
router.delete("/account", authenticate, requireCsrf, authRateLimit, validate({ body: deleteAccountSchema }), asyncHandler(AuthController.deleteAccount));

export default router;
