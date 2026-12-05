import { Schema, model, Types } from "mongoose";

export interface IAdminAuditLog {
  adminId: Types.ObjectId;
  actorRole?: "admin" | "mentor" | "system";
  actorEmail?: string | null;
  action: string;
  entityType: string;
  entityId?: Types.ObjectId | null;
  summary: string;
  createdAt: Date;
  updatedAt: Date;
}

const AdminAuditLogSchema = new Schema<IAdminAuditLog>(
  {
    adminId: { type: Schema.Types.ObjectId, ref: "User", required: true, index: true },
    actorRole: { type: String, enum: ["admin", "mentor", "system"], default: "admin" },
    actorEmail: { type: String, default: null, maxlength: 254 },
    action: { type: String, required: true, maxlength: 120 },
    entityType: { type: String, required: true, maxlength: 120 },
    entityId: { type: Schema.Types.ObjectId, default: null },
    summary: { type: String, required: true, maxlength: 300 },
  },
  { timestamps: true, versionKey: false }
);
AdminAuditLogSchema.index({ createdAt: -1 });
export const AdminAuditLogModel = model<IAdminAuditLog>("AdminAuditLog", AdminAuditLogSchema);
