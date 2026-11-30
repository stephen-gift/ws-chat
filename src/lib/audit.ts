// Append-only record of every admin action. Server-only.
import { getDb } from "./mongodb";

export type AuditAction =
  | "user.ban"
  | "user.unban"
  | "user.set-role"
  | "user.revoke-sessions"
  | "message.delete"
  | "message.restore"
  | "room.lock"
  | "room.unlock"
  | "room.clear";

export type AuditEntry = {
  at: Date;
  actor: { id: string; name: string };
  action: AuditAction;
  target: { type: "user" | "message" | "room"; id: string; label: string };
  details?: Record<string, unknown>;
};

async function auditLog() {
  return (await getDb()).collection<AuditEntry>("auditLog");
}

export async function recordAudit(entry: Omit<AuditEntry, "at">) {
  await (await auditLog()).insertOne({ ...entry, at: new Date() });
}

export async function listAudit(before?: Date, limit = 50) {
  const docs = await (await auditLog())
    .find(before ? { at: { $lt: before } } : {})
    .sort({ at: -1 })
    .limit(limit + 1)
    .toArray();
  return {
    entries: docs.slice(0, limit).map(({ _id, at, ...rest }) => ({ id: String(_id), at: at.toISOString(), ...rest })),
    hasMore: docs.length > limit,
  };
}
