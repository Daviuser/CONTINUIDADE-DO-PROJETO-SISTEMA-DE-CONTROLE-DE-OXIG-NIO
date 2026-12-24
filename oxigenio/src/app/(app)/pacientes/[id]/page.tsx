import { PageTitle } from "@/components/ui/PageTitle";
import { OP_LABEL } from "@/lib/labels";
import { notFound } from "next/navigation";
import { db } from "@/lib/db";
import { requireUser } from "@/lib/auth";
import { fmtDate, fmtDateTime } from "@/lib/format";
import { inputCls, btnCls, dangerCls } from "@/lib/ui";
import { PatientForm } from "../PatientForm";
import { setPatientStatus } from "../actions";

export const dynamic = "force-dynamic";

export default async function Paciente({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ erro?: string; ok?: string }> }) {
  const user = await requireUser();
  const { id } = await params; const { erro, ok } = await searchParams;
  const p = await db.patient.findUnique({ where: { id } });
  if (!p) notFound();
  const [beds, moves, tot] = await Promise.all([
    db.bedMovement.findMany({ where: { patientId: id }, orderBy: { occurredAt: "desc" } }),
    db.stockMovement.findMany({ where: { patientId: id }, orderBy: [{ occurredAt: "desc" }, { createdAt: "desc" }], take: 50, include: { cylinderType: true } }),
    db.stockMovement.groupBy({ by: ["operation"], where: { patientId: id, status: "CONFIRMADA", reversalOfId: null }, _sum: { quantity: true } }),
  ]);
  const delivered = tot.find(t => t.operation === "ENTREGA_DOMICILIAR")?._sum.quantity ?? 0;
  const collected = tot.find(t => t.operation === "RECOLHIMENTO_DOMICILIAR")?._sum.quantity ?? 0;
  const history = await db.auditLog.findMany({ where: { entity: "Patient", entityId: id }, orderBy: { at: "desc" }, take: 50 });
  const writer = user.role !== "CONSULTA";
  return (
    <div className="space-y-6 max-w-4xl">
      <div><PageTitle icon="users">{p.fullName}</PageTitle>
        <p className="text-sm text-neutral-500">{p.status === "ATIVO" ? "Ativo" : `Inativo desde ${fmtDate(p.endDate)}`} · início em {fmtDate(p.startDate)}</p></div>
      {erro && <p role="alert" className="alert alert-error">{erro}</p>}
      {ok && <p className="alert alert-ok">Salvo com sucesso.</p>}
      {!p.cylinderSize && p.cylinderQty > 0 && (
        <p className="alert alert-error">Cadastro anterior com {p.cylinderQty} cilindro(s) sem categoria. Confira os vínculos e o estoque antes de movimentar.</p>
      )}
      <PatientForm p={p} readOnly={!writer} />
      {writer && (
        <form action={setPatientStatus} className="card p-4 flex flex-wrap items-end gap-3">
          <input type="hidden" name="id" value={p.id} />
          {p.status === "ATIVO" ? (<>
            <input type="hidden" name="status" value="INATIVO" />
            <label className="text-sm flex-1 min-w-48">Motivo do encerramento *<input name="reason" required className={inputCls} /></label>
            <button className={dangerCls}>Encerrar acompanhamento</button></>) : (<>
            <input type="hidden" name="status" value="ATIVO" />
            <button className={btnCls}>Reativar acompanhamento</button></>)}
          <p className="text-xs text-neutral-500 w-full">O histórico do paciente é sempre preservado.</p>
        </form>)}
      <section><h2 className="font-semibold mb-2">Histórico de camas hospitalares</h2>
        <ul className="card divide-y text-sm">
          {beds.map(m => <li key={m.id} className="flex flex-wrap gap-x-4 gap-y-1 p-3">
            <strong>{m.delta > 0 ? "Entrega" : "Devolução"} · {Math.abs(m.delta)}</strong>
            <span>{fmtDateTime(m.occurredAt)}</span><span>{m.responsibleName}</span>
          </li>)}
          {!beds.length && <li className="empty-state">Nenhuma movimentação de camas.</li>}
        </ul>
      </section>
      <section><h2 className="font-semibold mb-2">Histórico de cilindros</h2>
        <p className="text-sm text-neutral-600 mb-2">Registrados no sistema: {delivered} entregue(s) · {collected} recolhido(s). Registre novas operações em “Entregas e recolhimentos”.</p>
        <div className="card overflow-x-auto"><table className="w-full text-sm">
          <thead><tr>{["Data", "Operação", "Categoria", "Qtd.", "Responsável", "Situação"].map(h => <th key={h}>{h}</th>)}</tr></thead>
          <tbody>{moves.map(m => <tr key={m.id} className={"border-t " + (m.status === "ESTORNADA" ? "text-neutral-400 line-through" : "")}><td>{fmtDate(m.occurredAt)}</td><td>{OP_LABEL[m.operation]}{m.reversalOfId && " (estorno)"}</td><td>{m.cylinderType.size}</td><td>{m.quantity}</td><td>{m.responsibleName}</td><td>{m.status === "ESTORNADA" ? "Estornada" : "Confirmada"}</td></tr>)}
            {!moves.length && <tr><td colSpan={6} className="empty-state">Nenhuma movimentação registrada.</td></tr>}</tbody></table></div></section>
      <section><h2 className="font-semibold mb-2">Histórico de alterações</h2>
        <ul className="card divide-y text-sm">{history.map(h => (
          <li key={h.id} className="p-2">{fmtDateTime(h.at)} — {h.action.replaceAll("_", " ").toLowerCase()}{h.reason && <> · motivo: {h.reason}</>}</li>))}
          {!history.length && <li className="empty-state">Sem alterações registradas.</li>}</ul></section>
    </div>
  );
}
