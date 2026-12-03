import { z } from "zod";
import { objectId } from "./common.validators.js";

const draftType = z.enum(["scene-deck", "course", "video-plan", "notes"]);
const draftStatus = z.enum(["draft", "approved", "published"]);
const modifiableDraftStatus = z.enum(["draft", "approved"]);

export const adminAiIdParamsSchema = z.object({ id: objectId }).strict();
export const adminAiConversationQuerySchema = z.object({}).strict();
export const adminAiDraftQuerySchema = z.object({ type: draftType.optional(), status: draftStatus.optional() }).strict();
export const adminAiContextSchema = z.object({
  courseId: objectId.optional(),
  videoId: objectId.optional(),
}).strict();
export const adminAiChatSchema = z.object({
  message: z.string().trim().min(1).max(12_000),
  conversationId: objectId.optional(),
  intent: z.object({ type: z.literal("scene-deck"), brief: z.record(z.string(), z.unknown()) }).strict().optional(),
  context: adminAiContextSchema.optional(),
}).strict();
export const adminAiDraftUpdateSchema = z.object({ title: z.string().trim().min(1).max(180).optional(), status: modifiableDraftStatus.optional() }).strict().refine((input) => Boolean(input.title || input.status), "Provide a title or status.");
