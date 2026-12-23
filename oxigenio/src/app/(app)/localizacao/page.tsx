import { PageTitle } from "@/components/ui/PageTitle";
import { CylinderGrid } from "@/components/ui/CylinderGrid";
import { LocationSearch } from "@/components/ui/LocationSearch";
import { db } from "@/lib/db";
import { sizes, field } from "@/lib/patient-cylinders";
import Link from "next/link";
import { requireUser } from "@/lib/auth";
import { locationOverview } from "@/lib/stock";
import { Icon } from "@/components/Icon";
import { LEGACY_CODES } from "@/lib/labels";

export const dynamic = "force-dynamic";

export default async function Localizacao() {
  await requireUser();
  const [rows, linked, balances] = await Promise.all([
    locationOverview(),
    db.patient.aggregate({ _sum: { cylinderP: true, cylinderM: true, cylinderG: true } }),
    db.stockBalance.findMany({ where: { location: { code: "DOMICILIO" }, condition: "CHEIO" }, include: { cylinderType: true } }),
  ]);
  return (
    <>
      <div><PageTitle icon="building">Localização</PageTitle><p className="mt-1 text-sm text-slate-500">Selecione um setor para consultar saldos ou movimentar equipamentos.</p></div>
      <LocationSearch names={[...rows.map(r => r.name), "Domicílio pacientes"]}>

        {rows.map(r => (
          <Link key={r.code} href={`/localizacao/${r.code}`} className="card block p-4 transition hover:-translate-y-0.5 hover:shadow-md">
            <div className="flex items-center gap-3"><span className="grid h-10 w-10 place-items-center rounded-xl bg-verde-50 text-verde-700"><Icon name="building" /></span><p className="font-display font-bold leading-tight">{r.name}</p><Icon name="next" className="ml-auto h-4 w-4 shrink-0 text-slate-500" /></div>
            <CylinderGrid balances={r.cylinders} />
            <div className="mt-3 flex flex-wrap justify-between gap-1 text-xs text-slate-600"><span>{r.cil} cilindros</span><span>Fluxôm. <b>{r.flowComum + r.flowIntub}</b></span><span>Máquinas <b>{r.machines}</b></span></div>
            {LEGACY_CODES.includes(r.code) && <p className="mt-2 text-xs font-medium text-laranja-600">Saldo anterior: transfira para Emergência ou Estabilização.</p>}
          </Link>))}
        <Link href="/pacientes" className="card block p-4 transition hover:-translate-y-0.5 hover:shadow-md">
          <p className="flex items-center gap-2 font-display font-bold"><Icon name="home" />Domicílio · pacientes</p>
          <p className="mt-2 text-xs">Vinculados / estoque domiciliar</p>
          <div className="mt-2 flex flex-wrap gap-2">{sizes.map(size => {
            const assigned = linked._sum[field(size)] ?? 0;
            const stock = balances.find(b => b.cylinderType.size === size)?.quantity ?? 0;
            return <span key={size} className="badge badge-muted">{size}: {assigned} / {stock}{assigned > stock && " · conferir estoque"}</span>;
          })}</div>
        </Link>
      </LocationSearch>
      <p className="text-xs text-slate-500">Cilindros e fluxômetros que estão dentro de máquinas de intubação aparecem na tela da máquina, para nunca serem contados duas vezes.</p>
    </>
  );
}
