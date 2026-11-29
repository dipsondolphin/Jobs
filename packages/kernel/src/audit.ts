import { newId } from "./ids.ts";
import type { Database } from "./db.ts";

export interface AuditInput {
  actorId?: string | null;
  actorType?: "user" | "service" | "system" | "admin";
  tenantId?: string | null;
  action: string;
  resourceType: string;
  resourceId?: string | null;
  outcome?: "success" | "failure" | "denied";
  ip?: string | null;
  userAgent?: string | null;
  requestId?: string | null;
  metadata?: Record<string, unknown>;
}

/** Append-only audit trail. Never updated, never deleted by application code. */
export async function audit(db: Database, schema: string, input: AuditInput): Promise<void> {
  await db.query(
    `INSERT INTO "${schema}".audit_log
      (id, actor_id, actor_type, tenant_id, action, resource_type, resource_id,
       outcome, ip, user_agent, request_id, metadata)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12::jsonb)`,
    [
      newId("aud"),
      input.actorId ?? null,
      input.actorType ?? "user",
      input.tenantId ?? null,
      input.action,
      input.resourceType,
      input.resourceId ?? null,
      input.outcome ?? "success",
      input.ip ?? null,
      input.userAgent ?? null,
      input.requestId ?? null,
      JSON.stringify(input.metadata ?? {}),
    ],
  );
}
