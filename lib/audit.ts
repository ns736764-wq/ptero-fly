import "server-only";
import { randomUUID } from "node:crypto";

export type AuditOutcome = "success" | "denied" | "error";

export function recordAuditEvent(entry: {
  actorId: string | null;
  serverId: string | null;
  operation: string;
  outcome: AuditOutcome;
  correlationId?: string;
}) {
  const payload = {
    type: "audit",
    timestamp: new Date().toISOString(),
    correlationId: entry.correlationId || randomUUID(),
    actorId: entry.actorId || "anonymous",
    serverId: entry.serverId || null,
    operation: entry.operation,
    outcome: entry.outcome,
  };
  console.info(JSON.stringify(payload));
  return payload.correlationId;
}
