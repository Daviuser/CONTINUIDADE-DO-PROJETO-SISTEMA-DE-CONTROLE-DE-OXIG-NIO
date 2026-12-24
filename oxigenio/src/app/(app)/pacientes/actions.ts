"use server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { db } from "@/lib/db";
import { Prisma } from "@prisma/client";
import { changes, equipmentSchema } from "@/lib/patient-cylinders";
import { recordMovement, StockError } from "@/lib/stock";
import { audit } from "@/lib/audit";
import { requireWriter } from "@/lib/perm";
import { formObj, parseDate } from "@/lib/format";

const schema = z.object({
  id: z.string().optional(),
  fullName: z.string().min(3, "Informe o nome completo."),
  phone: z.string().max(30).optional(),
  address: z.string().min(2, "Informe o endereço."),
  neighborhood: z.string().optional(),
  village: z.string().optional(),
  reference: z.string().optional(),
  ...equipmentSchema.shape,
  version: z.string().datetime().optional(),
  requestKey: z.string().uuid(),
  returnCondition: z.enum(["VAZIO", "CHEIO"]).default("VAZIO"),
  flowLpm: z.string().optional(),
  startDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Informe a data de início."),
  notes: z.string().optional(),
  responsibleId: z.string().optional(),
});

export async function savePatient(fd: FormData) {
  const user = await requireWriter();
  const p = schema.safeParse(formObj(fd));
  const rawId = fd.get("id");
  const back = typeof rawId === "string" && rawId ? `/pacientes/${rawId}` : "/pacientes/novo";
  if (!p.success) redirect(`${back}?erro=${encodeURIComponent(p.error.issues[0].message)}`);
  const { id, startDate, version, requestKey, returnCondition, cylinderP, cylinderM, cylinderG, ...rest } = p.data;
  const data = { ...rest, startDate: parseDate(startDate) };
  let savedId: string;
  try {
    savedId = await db.$transaction(async tx => {
      const before = id ? await tx.patient.findUnique({ where: { id } }) : null;
      if (id && (!before || before.updatedAt.toISOString() !== version)) {
        throw new StockError("Ficha alterada. Confira as quantidades atuais antes de salvar novamente.");
      }
      const delta = data.beds - (before?.beds ?? 0);
      if (delta && before?.status === "INATIVO") {
        throw new StockError("Reative o acompanhamento para movimentar camas.");
      }
      const patient = id
        ? await tx.patient.update({ where: { id, updatedAt: before!.updatedAt }, data })
        : await tx.patient.create({ data: { ...data, id: requestKey, responsibleId: data.responsibleId ?? user.id } });
      if (delta) {
        await tx.bedMovement.create({ data: {
          patientId: patient.id, delta, requestKey, createdById: user.id, responsibleName: user.name,
        } });
      }
      for (const { size, delta } of changes(patient, { cylinderP, cylinderM, cylinderG })) {
        const home = { loc: "DOMICILIO", cond: "CHEIO" } as const;
        await recordMovement(tx, {
          operation: delta > 0 ? "ENTREGA_DOMICILIAR" : "RECOLHIMENTO_DOMICILIAR",
          patientId: patient.id, size, quantity: Math.abs(delta), occurredAt: new Date(),
          from: delta > 0 ? { loc: "HOSPITAL", cond: "CHEIO" } : home,
          to: delta > 0 ? home : { loc: "HOSPITAL", cond: returnCondition },
          responsibleName: user.name, userId: user.id, requestKey: requestKey + "|" + size,
          notes: "Alteração pela ficha do paciente",
        });
      }
      const after = await tx.patient.findUniqueOrThrow({ where: { id: patient.id } });
      await audit({ userId: user.id, action: id ? "PACIENTE_EDITADO" : "PACIENTE_CRIADO",
        entity: "Patient", entityId: patient.id, before, after }, tx);
      return patient.id;
    }, { timeout: 15000 });
  } catch (e) {
    if (e instanceof StockError) redirect(back + "?erro=" + encodeURIComponent(e.message));
    if (e instanceof Prisma.PrismaClientKnownRequestError && ["P2002", "P2025", "P2034"].includes(e.code)) {
      redirect(back + "?erro=" + encodeURIComponent("Envio repetido ou ficha alterada. Confira os dados atuais."));
    }
    throw e;
  }
  revalidatePath("/pacientes");
  redirect("/pacientes/" + savedId + "?ok=1");
}

// Encerrar/reativar: nunca apaga histórico
export async function setPatientStatus(fd: FormData) {
  const user = await requireWriter();
  const id = String(fd.get("id"));
  const status = fd.get("status") === "INATIVO" ? "INATIVO" : "ATIVO";
  const reason = String(fd.get("reason") ?? "").trim();
  if (status === "INATIVO" && reason.length < 3) redirect(`/pacientes/${id}?erro=${encodeURIComponent("Informe o motivo do encerramento.")}`);
  const before = await db.patient.findUnique({ where: { id } });
  if (!before) redirect("/pacientes");
  const after = await db.patient.update({ where: { id }, data: { status, endDate: status === "INATIVO" ? new Date() : null } });
  await audit({ userId: user.id, action: status === "INATIVO" ? "PACIENTE_ENCERRADO" : "PACIENTE_REATIVADO",
    entity: "Patient", entityId: id, before: { status: before.status }, after: { status: after.status }, reason });
  redirect(`/pacientes/${id}?ok=1`);
}
