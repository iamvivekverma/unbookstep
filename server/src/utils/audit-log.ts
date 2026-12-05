import { logger } from "../config/logger.js";
import { AdminAuditLogModel } from "../models/AdminAuditLog.model.js";

export type AuditActorRole = "admin" | "mentor" | "system";

export interface AuditEntryInput {
  actorId: string;
  actorRole?: AuditActorRole;
  actorEmail?: string | null;
  action: string;
  entityType: string;
  entityId?: unknown;
  summary: string;
}

/**
 * Persists an audit trail entry for admin and mentor moderation/authoring mutations.
 * Failures are logged cleanly instead of crashing already-committed mutations.
 */
export async function recordAudit(entry: AuditEntryInput): Promise<void> {
  try {
    await AdminAuditLogModel.create({
      adminId: entry.actorId as never,
      actorRole: entry.actorRole ?? "admin",
      actorEmail: entry.actorEmail ?? null,
      action: entry.action,
      entityType: entry.entityType,
      entityId: (entry.entityId ?? null) as never,
      summary: entry.summary.slice(0, 300),
    });
  } catch (err) {
    logger.warn({ err, action: entry.action, entityType: entry.entityType }, "failed to persist audit log entry");
  }
}
