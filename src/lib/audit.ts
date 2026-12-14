import "server-only";
import { db } from "../db";
import { auditLogs } from "../db/schema";
import { clientIp } from "./request";

export async function audit(actor: { id: string; email: string }, action: string, target?: string, meta?: unknown) {
  await db.insert(auditLogs).values({ actorId: actor.id, actorEmail: actor.email, action, target, meta, ip: await clientIp() });
}
