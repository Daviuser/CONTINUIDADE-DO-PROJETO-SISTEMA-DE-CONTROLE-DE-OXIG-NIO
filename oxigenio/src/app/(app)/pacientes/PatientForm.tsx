import { BedField } from "./BedField";
import { randomUUID } from "crypto";
import { sizes, field } from "@/lib/patient-cylinders";
import { inputCls } from "@/lib/ui";
import { toInputDate } from "@/lib/format";
import { savePatient } from "./actions";
import type { Patient } from "@prisma/client";
import { SubmitButton } from "@/components/ui/SubmitButton";

export function PatientForm({ p, readOnly }: { p?: Patient; readOnly?: boolean }) {
  const F = ({ n, label, req, type = "text", def }: { n: string; label: string; req?: boolean; type?: string; def?: string | number | null }) => (
    <label className="block text-sm">{label}{req && " *"}
      <input name={n} type={type} required={req} defaultValue={def ?? ""} disabled={readOnly} className={inputCls} /></label>);
  return (
    <form action={savePatient} className="card p-4 grid md:grid-cols-2 gap-3">
      {p && <input type="hidden" name="id" value={p.id} />}
      <div className="md:col-span-2"><F n="fullName" label="Nome completo" req def={p?.fullName} /></div>
      <F n="phone" label="Telefone de contato" type="tel" def={p?.phone} />
      <F n="address" label="Endereço" req def={p?.address} />
      <F n="neighborhood" label="Bairro" def={p?.neighborhood} />
      <F n="village" label="Povoado / localidade" def={p?.village} />
      <div className="md:col-span-2"><F n="reference" label="Referência para localização" def={p?.reference} /></div>
      <input type="hidden" name="requestKey" value={randomUUID()} />
      {p && <input type="hidden" name="version" value={p.updatedAt.toISOString()} />}
      <BedField current={p?.beds ?? 0} locked={!!readOnly || p?.status === "INATIVO"} />
      <fieldset className="md:col-span-2 space-y-2">
        <legend className="text-sm font-semibold">Cilindros com o paciente</legend>
        <div className="grid grid-cols-3 gap-3">
          {sizes.map(size => <label className="text-sm" key={size}>Qtd. {size}
            <input name={field(size)} type="number" min={0} step={1} required defaultValue={p?.[field(size)] ?? 0}
              disabled={readOnly || p?.status === "INATIVO"} className={inputCls} />
            {p?.status === "INATIVO" && <input type="hidden" name={field(size)} value={p[field(size)]} />}
          </label>)}
        </div>
        {!readOnly && <p className="text-xs text-neutral-500">Informe o total atual. Aumentos retiram cheios do hospital e reduções registram devoluções. Não repita a operação em Domicílio.</p>}
        {!readOnly && p?.status === "ATIVO" && <label className="block text-sm">Estado dos cilindros devolvidos em caso de redução
          <select name="returnCondition" className={inputCls}><option value="VAZIO">Vazio</option><option value="CHEIO">Cheio</option></select>
        </label>}
      </fieldset>
      <F n="flowLpm" label="Fluxo / consumo informado" def={p?.flowLpm} />
      <F n="startDate" label="Data de início do acompanhamento" type="date" req def={toInputDate(p?.startDate)} />
      <label className="block text-sm md:col-span-2">Observações
        <textarea name="notes" defaultValue={p?.notes ?? ""} disabled={readOnly} rows={3} className={inputCls} /></label>
      {!readOnly && <div className="md:col-span-2"><SubmitButton icon="check">{p ? "Salvar alterações" : "Cadastrar paciente"}</SubmitButton></div>}
    </form>
  );
}
