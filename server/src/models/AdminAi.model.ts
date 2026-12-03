import { Schema, model, Types } from "mongoose";

export type AdminAiDraftType = "scene-deck" | "course" | "video-plan" | "notes";
export type AdminAiDraftStatus = "draft" | "approved" | "published";

export interface IAdminAiConversation {
  adminId: Types.ObjectId;
  title: string;
  contextCourseId?: Types.ObjectId | null;
  contextLessonId?: Types.ObjectId | null;
  createdAt: Date;
  updatedAt: Date;
}

const AdminAiConversationSchema = new Schema<IAdminAiConversation>(
  {
    adminId: { type: Schema.Types.ObjectId, ref: "User", required: true, index: true },
    title: { type: String, required: true, trim: true, maxlength: 120 },
    contextCourseId: { type: Schema.Types.ObjectId, ref: "Course", default: null },
    contextLessonId: { type: Schema.Types.ObjectId, ref: "Lesson", default: null },
  },
  { timestamps: true, versionKey: false }
);
AdminAiConversationSchema.index({ adminId: 1, updatedAt: -1 });

export interface IAdminAiArtifact {
  draftId: Types.ObjectId;
  kind: AdminAiDraftType;
  title: string;
  meta?: string | null;
  notes: string[];
}

const AdminAiArtifactSchema = new Schema<IAdminAiArtifact>(
  {
    draftId: { type: Schema.Types.ObjectId, ref: "AdminAiDraft", required: true },
    kind: { type: String, enum: ["scene-deck", "course", "video-plan", "notes"], required: true },
    title: { type: String, required: true, maxlength: 180 },
    meta: { type: String, default: null, maxlength: 240 },
    notes: { type: [String], default: [] },
  },
  { _id: false, versionKey: false }
);

export interface IAdminAiMessage {
  conversationId: Types.ObjectId;
  role: "user" | "assistant";
  content: string;
  artifacts: IAdminAiArtifact[];
  createdAt: Date;
  updatedAt: Date;
}

const AdminAiMessageSchema = new Schema<IAdminAiMessage>(
  {
    conversationId: { type: Schema.Types.ObjectId, ref: "AdminAiConversation", required: true, index: true },
    role: { type: String, enum: ["user", "assistant"], required: true },
    content: { type: String, required: true, maxlength: 20_000 },
    artifacts: { type: [AdminAiArtifactSchema], default: [] },
  },
  { timestamps: true, versionKey: false }
);
AdminAiMessageSchema.index({ conversationId: 1, createdAt: 1 });

export interface IAdminAiDraft {
  adminId: Types.ObjectId;
  conversationId?: Types.ObjectId | null;
  type: AdminAiDraftType;
  title: string;
  content: Record<string, unknown>;
  htmlContent?: string | null;
  status: AdminAiDraftStatus;
  createdAt: Date;
  updatedAt: Date;
}

const AdminAiDraftSchema = new Schema<IAdminAiDraft>(
  {
    adminId: { type: Schema.Types.ObjectId, ref: "User", required: true, index: true },
    conversationId: { type: Schema.Types.ObjectId, ref: "AdminAiConversation", default: null, index: true },
    type: { type: String, enum: ["scene-deck", "course", "video-plan", "notes"], required: true, index: true },
    title: { type: String, required: true, trim: true, maxlength: 180 },
    content: { type: Schema.Types.Mixed, required: true },
    htmlContent: { type: String, default: null, maxlength: 750_000 },
    status: { type: String, enum: ["draft", "approved", "published"], default: "draft", index: true },
  },
  { timestamps: true, versionKey: false }
);
AdminAiDraftSchema.index({ adminId: 1, updatedAt: -1 });
AdminAiDraftSchema.index({ type: 1, status: 1, updatedAt: -1 });

export const AdminAiConversationModel = model<IAdminAiConversation>("AdminAiConversation", AdminAiConversationSchema);
export const AdminAiMessageModel = model<IAdminAiMessage>("AdminAiMessage", AdminAiMessageSchema);
export const AdminAiDraftModel = model<IAdminAiDraft>("AdminAiDraft", AdminAiDraftSchema);
