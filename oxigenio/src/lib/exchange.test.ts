import { randomUUID } from "node:crypto";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { db } from "./db";
import { exchangeLocal } from "./stock";

vi.mock("server-only", () => ({}));
// Use um schema local vazio criado com prisma db push.
vi.mock("./db", async () => {
  const { PrismaClient } = await import("@prisma/client");
  const url = process.env.EXCHANGE_TEST_URL;
  if (!url) return { db: null };
  if (!/^postgresql:\/\/postgres@127\.0\.0\.1:\d+\/postgres\?schema=exchange_test$/.test(url))
    throw new Error("Use um PostgreSQL local descartável com schema exchange_test.");
  return { db: new PrismaClient({ datasourceUrl: url }) };
});

describe.skipIf(!process.env.EXCHANGE_TEST_URL)("Troca local no PostgreSQL", () => {
  const code = "PEDIATRIA";
  const input = (P = 1, M = 0, G = 0) => ({
    requestKey: randomUUID(), code, userId: "operator", responsibleName: "Teste", quantities: { P, M, G },
  });
  const snapshot = async () => ({
    balances: await db.stockBalance.findMany({ orderBy: [{ locationId: "asc" }, { cylinderTypeId: "asc" }, { condition: "asc" }] }),
    movements: await db.stockMovement.count(), logs: await db.auditLog.count(),
  });
  beforeAll(async () => {
    for (const id of [code, "HOSPITAL", "DOMICILIO", "TRANSPORTE"])
      await db.location.create({ data: { id, code: id, name: id } });
    for (const size of ["P", "M", "G"] as const) {
      await db.cylinderType.create({ data: { size, id: size, label: size } });
      for (const locationId of [code, "HOSPITAL"])
        await db.stockBalance.create({ data: { locationId, cylinderTypeId: size, condition: "CHEIO", quantity: 2 } });
    }
  });
  beforeEach(async () => {
    await db.stockBalance.updateMany({ where: { condition: "CHEIO" }, data: { quantity: 2 } });
    await db.stockBalance.updateMany({ where: { condition: "VAZIO" }, data: { quantity: 0 } });
  });
  it.each([[1, 0, 0], [2, 1, 2]])("troca P=%i M=%i G=%i", async (p, m, g) => {
    const data = input(p, m, g);
    await exchangeLocal(data);
    const { balances } = await snapshot();
    const log = await db.auditLog.findFirstOrThrow({ where: { action: "TROCA_LOCAL", after: { path: ["requestKey"], equals: "troca:" + data.requestKey } } });
    const { pairs } = log.after as { pairs: { size: string; quantity: number; returnId: string; deliveryId: string }[] };
    expect(pairs).toHaveLength([p, m, g].filter(Boolean).length);
    for (const [size, qty] of Object.entries(data.quantities)) {
      const balance = (loc: string, cond: string) => balances.find(b => b.locationId === loc && b.condition === cond && b.cylinderTypeId === size)?.quantity ?? 0;
      expect([balance(code, "CHEIO"), balance("HOSPITAL", "CHEIO"), balance("HOSPITAL", "VAZIO")]).toEqual([2, 2 - qty, qty]);
      if (!qty) continue;
      const pair = pairs.find(x => x.size === size)!;
      expect(pair.quantity).toBe(qty);
      for (const [id, operation] of [[pair.returnId, "DEVOLUCAO_LOCAL"], [pair.deliveryId, "SAIDA_LOCAL"]])
        expect(await db.stockMovement.findUnique({ where: { id } })).toMatchObject({ operation, quantity: qty, cylinderTypeId: size });
    }
  });
  it.each([code, "HOSPITAL"])("reverte todo o lote se faltar G em %s", async locationId => {
    await db.stockBalance.updateMany({ where: { locationId, cylinderTypeId: "G", condition: "CHEIO" }, data: { quantity: 0 } });
    const before = await snapshot();
    await expect(exchangeLocal(input(1, 1, 1))).rejects.toThrow("Saldo insuficiente");
    expect(await snapshot()).toEqual(before);
  });
  it.each([true, false])("concorrência com chave repetida = %s", async repeat => {
    const a = input(2);
    const before = await snapshot();
    const results = await Promise.allSettled([exchangeLocal(a), exchangeLocal(repeat ? a : input(2))]);
    expect(results.filter(r => r.status === "fulfilled" && !r.value.duplicate)).toHaveLength(1);
    expect(results.filter(r => r.status === "fulfilled" && r.value.duplicate)).toHaveLength(repeat ? 1 : 0);
    if (!repeat) expect(results.find(r => r.status === "rejected")?.reason.message).toContain("Saldo insuficiente");
    expect(await snapshot()).toMatchObject({ movements: before.movements + 2, logs: before.logs + 3 });
  });
});
