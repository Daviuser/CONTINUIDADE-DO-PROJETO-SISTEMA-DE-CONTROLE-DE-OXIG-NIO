import { describe, expect, it, vi } from "vitest";
import type { Prisma } from "@prisma/client";
import { countsSchema, equipmentSchema, changes } from "./patient-cylinders";
import { recordMovement, type MoveInput } from "./stock";

vi.mock("server-only", () => ({}));
vi.mock("./db", () => ({ db: {} }));

describe("Cilindros do paciente", () => {
  const input = { cylinderP: "3", cylinderM: "1", cylinderG: "2" };
  it("aceita três categorias e movimenta somente as diferenças", () => {
    const counts = countsSchema.parse(input);
    expect(changes({ cylinderP: 0, cylinderM: 2, cylinderG: 2 }, counts)).toEqual([
      { size: "P", delta: 3 }, { size: "M", delta: -1 },
    ]);
    expect(changes(counts, counts)).toEqual([]);
  });

  it.each([0, 2])("mantém camas separadas de %i cilindros P", cylinderP => {
    const counts = { cylinderP, cylinderM: 0, cylinderG: 0 };
    const equipment = equipmentSchema.parse({
      cylinderP: String(cylinderP), cylinderM: "0", cylinderG: "0", beds: "2",
    });
    expect(equipment).toEqual({ ...counts, beds: 2 });
    expect(changes(counts, equipment)).toEqual([]);
  });

  it.each(["-1", "1.5", "1e2", "", "2147483648", undefined])("rejeita total de camas inválido %s", beds => {
    expect(equipmentSchema.safeParse({ ...input, beds }).success).toBe(false);
  });

  it.each(["-1", "1.5", "1e2", "", "2147483648", undefined])("rejeita quantidade inválida %s", value => {
    expect(countsSchema.safeParse({ ...input, cylinderM: value }).success).toBe(false);
  });

  it.each(["RECOLHIMENTO_DOMICILIAR", "SUBSTITUICAO_DOMICILIAR"] as const)(
    "%s exige saldo suficiente do próprio paciente na categoria escolhida", async operation => {
      const updateMany = vi.fn().mockResolvedValue({ count: 0 });
      const tx = { patient: { updateMany } } as unknown as Prisma.TransactionClient;
      const movement: MoveInput = { operation, patientId: "abc", size: "G", quantity: 2,
        userId: "u", occurredAt: new Date(), responsibleName: "Operador" };
      await expect(recordMovement(tx, movement)).rejects.toThrow("sem cilindros G suficientes");
      expect(updateMany).toHaveBeenCalledWith({
        where: { id: "abc", status: "ATIVO", cylinderG: { gte: 2 } },
        data: { cylinderG: { increment: operation === "RECOLHIMENTO_DOMICILIAR" ? -2 : 0 } },
      });
    });
});
