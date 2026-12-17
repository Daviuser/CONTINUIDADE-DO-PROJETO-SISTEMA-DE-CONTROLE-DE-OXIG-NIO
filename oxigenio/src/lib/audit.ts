import "server-only";
import { db } from "./db";
import type { Prisma } from "@prisma/client";
const json = (value: unknown) => value == null ? undefined : JSON.parse(JSON.stringify(value)) as Prisma.InputJsonValue;
export async function audit(p: { userId?: string; action: string; entity: string; entityId?: string;
  before?: unknown; after?: unknown; reason?: string }, client: Pick<Prisma.TransactionClient, "auditLog"> = db) {
  await client.auditLog.create({ data: { userId: p.userId, action: p.action, entity: p.entity, entityId: p.entityId,
    before: json(p.before),
    after: json(p.after), reason: p.reason } });
}
