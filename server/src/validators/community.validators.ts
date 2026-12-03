import { z } from "zod";
import { objectId } from "./common.validators.js";

export const postCreateSchema = z.object({ title: z.string().trim().min(1).max(140), body: z.string().trim().min(1).max(5_000), tag: z.string().trim().toLowerCase().max(24).nullable().optional() }).strict();
export const postParamsSchema = z.object({ postId: objectId });
export const replyParamsSchema = z.object({ replyId: objectId });
export const replyCreateSchema = z.object({ body: z.string().trim().min(1).max(3_000) }).strict();
export const postsQuerySchema = z.object({ tag: z.string().trim().toLowerCase().max(24).optional(), page: z.coerce.number().int().min(1).default(1), limit: z.coerce.number().int().min(1).max(50).default(30) }).strict();
export const reviewCreateSchema = z.object({ body: z.string().trim().min(1).max(600), role: z.string().trim().max(50).optional() }).strict();
export const reviewsQuerySchema = z.object({ page: z.coerce.number().int().min(1).default(1), limit: z.coerce.number().int().min(1).max(50).default(20) }).strict();
