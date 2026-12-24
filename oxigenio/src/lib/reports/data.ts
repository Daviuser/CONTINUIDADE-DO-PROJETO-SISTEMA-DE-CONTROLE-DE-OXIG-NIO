import "server-only";
import type { Prisma, Role, StockOperation } from "@prisma/client";
import { db } from "@/lib/db";
import { fmtDate, parseDate, todayStr, fmtDateTime } from "@/lib/format";
import { cylinderSummary, flowmeterSummary } from "@/lib/stock";
import { sizes, field } from "@/lib/patient-cylinders";
import { OP_LABEL, LOC_LABEL, COND_LABEL, FM_OP_LABEL, FM_LOC_LABEL, SIZE_LABEL, INTERNAL_LOCATIONS, INTERNAL_CODES, FM_KIND_LABEL, LOCAL_FLOW_OP_LABEL, MACHINE_KIND_SHORT, ALL_INTERNAL_LOCATIONS, LEGACY_CODES } from "@/lib/labels";
import { REPORT_TYPES, type ReportParams } from "./params";
import { receiptDataUrl } from "@/lib/receipts";

export class ReportError extends Error { constructor(msg: string, public status = 400) { super(msg); } }

export type Cell = string | number;
export type Col = { header: string; width?: number | "*" | "auto"; align?: "left" | "right" | "center" };
export type Block = { heading?: string; columns: Col[]; rows: Cell[][]; totals?: Cell[]; note?: string };
export type ReceiptItem = { caption: string; image?: string; note?: string };
export type Report = { title: string; period: string; filters?: string; landscape?: boolean; blocks: Block[]; signatures: string[]; filename: string; receipts?: ReceiptItem[] };

const LIMIT = 5000;
// Início oficial da operação: meia-noite em America/Bahia (UTC-03:00).
const OFFICIAL_START = "2026-11-04";
const REPORT_TIME_ZONE_OFFSET = "T03:00:00.000Z";
// Uma única assinatura em todos os documentos: o responsável pelo oxigênio
const SIGNATURES = ["Responsável pelo oxigênio"];
const ALL_OPS = Object.keys(OP_LABEL) as StockOperation[];
const dash = (v?: string | null) => (v && v.trim() ? v : "—");
const sum = (a: number[]) => a.reduce((x, y) => x + y, 0);
const limitNote = (n: number) => (n >= LIMIT ? `Exibindo os primeiros ${LIMIT} registros; reduza o período para ver todos.` : undefined);
const loc = (l?: { code: string } | null, c?: string | null) => (l ? `${LOC_LABEL[l.code]}${c ? ` (${COND_LABEL[c].toLowerCase()})` : ""}` : "—");

function periodLabel(from?: string, to?: string) {
  if (from && to) return `Período: ${fmtDate(parseDate(from))} a ${fmtDate(parseDate(to))}`;
  if (from) return `Período: a partir de ${fmtDate(parseDate(from))}`;
  if (to) return `Período: até ${fmtDate(parseDate(to))}`;
  return "Período: todo o histórico registrado";
}
function filtersLabel(p: ReportParams) {
  return [p.size ? `Categoria: ${SIZE_LABEL[p.size]}` : "", p.responsible ? `Responsável: ${p.responsible}` : "", p.supplier ? `Fornecedor: ${p.supplier}` : "",
    p.bairro ? `Bairro: ${p.bairro}` : "", p.povoado ? `Povoado: ${p.povoado}` : "", p.patient ? "Paciente selecionado" : "", p.local ? `Local: ${LOC_LABEL[p.local] ?? p.local}` : ""].filter(Boolean).join(" · ") || undefined;
}

function dateFilter(p: ReportParams) {
  const from = p.from && p.from > OFFICIAL_START ? p.from : OFFICIAL_START;
  const through = p.to ? new Date(`${p.to}${REPORT_TIME_ZONE_OFFSET}`) : undefined;
  if (through) through.setUTCDate(through.getUTCDate() + 1);
  return { gte: new Date(`${from}${REPORT_TIME_ZONE_OFFSET}`), ...(through ? { lt: through } : {}) };
}
function bedHistory(p: ReportParams) {
  if (p.size || p.supplier || p.local) return [];
  return db.bedMovement.findMany({
    where: {
      occurredAt: dateFilter(p), patientId: p.patient,
      responsibleName: p.responsible ? { contains: p.responsible, mode: "insensitive" } : undefined,
      patient: {
        neighborhood: p.bairro ? { contains: p.bairro, mode: "insensitive" } : undefined,
        village: p.povoado ? { contains: p.povoado, mode: "insensitive" } : undefined,
      },
    },
    include: { patient: { select: { fullName: true, address: true } } },
    orderBy: { occurredAt: "asc" }, take: LIMIT,
  });
}

function stockWhere(p: ReportParams, ops: StockOperation[], validOnly: boolean): Prisma.StockMovementWhereInput {
  const w: Prisma.StockMovementWhereInput = { operation: { in: ops } };
  if (validOnly) { w.status = "CONFIRMADA"; w.reversalOfId = null; }
  w.occurredAt = dateFilter(p);
  if (p.size) w.cylinderType = { size: p.size };
  if (p.responsible) w.responsibleName = { contains: p.responsible, mode: "insensitive" };
  if (p.supplier) w.supplier = { contains: p.supplier, mode: "insensitive" };
  if (p.patient) w.patientId = p.patient;
  if (p.local) w.OR = [{ fromLocation: { code: p.local } }, { toLocation: { code: p.local } }];
  if (p.bairro || p.povoado) w.patient = {
    ...(p.bairro ? { neighborhood: { contains: p.bairro, mode: "insensitive" as const } } : {}),
    ...(p.povoado ? { village: { contains: p.povoado, mode: "insensitive" as const } } : {}) };
  return w;
}
function flowWhere(p: ReportParams, validOnly: boolean): Prisma.FlowmeterMovementWhereInput {
  const w: Prisma.FlowmeterMovementWhereInput = {};
  if (validOnly) { w.status = "CONFIRMADA"; w.reversalOfId = null; }
  w.occurredAt = dateFilter(p);
  if (p.responsible) w.responsibleName = { contains: p.responsible, mode: "insensitive" };
  return w;
}
function lfWhere(p: ReportParams): Prisma.FlowmeterLocationMovementWhereInput {
  const w: Prisma.FlowmeterLocationMovementWhereInput = {};
  w.occurredAt = dateFilter(p);
  if (p.responsible) w.responsibleName = { contains: p.responsible, mode: "insensitive" };
  if (p.local) w.OR = [{ fromLocation: { code: p.local } }, { toLocation: { code: p.local } }];
  return w;
}
const ORDER = [{ occurredAt: "asc" as const }, { createdAt: "asc" as const }];

// Recibos do fornecedor (foto) ligados a cada recebimento. Só JPEG/PNG podem ser embutidos no PDF; limite de 25 fotos por documento.
const MAX_RECEIPTS = 25;
async function receiptItems(rows: { occurredAt: Date; responsibleName: string; quantity: number; notes: string | null; cylinderType: { size: string }; receipt: { pathname: string; contentType: string } | null }[]): Promise<ReceiptItem[]> {
  // Uma foto pode valer para vários registros (P, M e G do mesmo abastecimento): agrupa pela foto e mostra uma só vez.
  const groups = new Map<string, { rc: { pathname: string; contentType: string }; list: typeof rows }>();
  for (const r of rows) if (r.receipt) { const g = groups.get(r.receipt.pathname) ?? { rc: r.receipt, list: [] as typeof rows }; g.list.push(r); groups.set(r.receipt.pathname, g); }
  const all = [...groups.values()];
  const items: ReceiptItem[] = await Promise.all(all.slice(0, MAX_RECEIPTS).map(async g => {
    const first = g.list[0];
    const sizes = ["P", "M", "G"].map(sz => { const q = sum(g.list.filter(r => r.cylinderType.size === sz).map(r => r.quantity)); return q ? `${sz}: ${q}` : ""; }).filter(Boolean).join(" · ");
    const caption = `Recebimento de ${fmtDate(first.occurredAt)} · Cilindros ${sizes} · Recebido por ${first.responsibleName}${first.notes ? " · Obs.: " + first.notes : ""}`;
    if (g.rc.contentType !== "image/jpeg" && g.rc.contentType !== "image/png") return { caption, note: "Foto em formato que o PDF não suporta (WEBP). Consulte o recibo no sistema." };
    const image = await receiptDataUrl(g.rc.pathname, g.rc.contentType);
    return image ? { caption, image } : { caption, note: "Não foi possível carregar a foto do recibo neste momento." };
  }));
  if (all.length > MAX_RECEIPTS) items.push({ caption: `Há mais ${all.length - MAX_RECEIPTS} recibo(s) neste período, não exibidos aqui. Reduza o período para ver todos.`, note: "" });
  return items;
}

async function inventoryBlocks(): Promise<Block[]> {
  const [{ rows, totals: t }, f] = await Promise.all([cylinderSummary(), flowmeterSummary()]);
  return [
    { heading: "QUANTIDADE DE CILINDROS DE OXIGÊNIO",
      columns: [{ header: "Categoria", width: "*" }, ...["Disponíveis (cheios)", "Vazios", "Em domicílio", "Nas enfermarias", "Nas máquinas", "Nos setores", "Com o fornecedor", "Indisponíveis", "Total"].map(h => ({ header: h, align: "right" as const }))],
      rows: rows.map(r => [r.label, r.hCheio, r.hVazio, r.dom, r.enf, r.maq, r.setores, r.forn, r.hIndisp, r.total]),
      totals: ["Total geral", t.hCheio, t.hVazio, t.dom, t.enf, t.maq, t.setores, t.forn, t.hIndisp, t.total],
      note: "Em domicílio, nas enfermarias e nas máquinas de intubação: cilindros em uso. Com o fornecedor: vazios enviados para troca e ainda não devolvidos." },
    { heading: "QUANTIDADE DE FLUXÔMETROS", columns: [{ header: "Localização", width: "*" }, { header: "Quantidade", width: 110, align: "right" }],
      rows: [["Hospital (disponíveis)", f.hospital], ["Domicílio", f.domicilio], ["Enfermarias", f.enfermarias], ["Máquinas de intubação", f.maquinas + f.maquinasIntub], ["Nos locais internos (setores)", f.locais]], totals: ["Total geral", f.total] },
  ];
}

async function reportPendingBySize(p: ReportParams) {
  const [sent, returned, settled, types] = await Promise.all([
    db.stockMovement.groupBy({ by: ["cylinderTypeId"], where: stockWhere(p, ["ENVIO_FORNECEDOR"], true), _sum: { quantity: true } }),
    db.stockMovement.groupBy({ by: ["cylinderTypeId"], where: stockWhere(p, ["RETORNO_FORNECEDOR"], true), _sum: { quantity: true } }),
    db.stockMovement.groupBy({ by: ["cylinderTypeId"], where: { ...stockWhere(p, ["ABASTECIMENTO"], true), fromLocation: { code: "TRANSPORTE" } }, _sum: { quantity: true } }),
    db.cylinderType.findMany({ orderBy: { size: "asc" } }),
  ]);
  const quantity = (rows: typeof sent, id: string) => rows.find(row => row.cylinderTypeId === id)?._sum.quantity ?? 0;
  return types.map(type => {
    const sentQty = quantity(sent, type.id);
    const returnedQty = quantity(returned, type.id) + quantity(settled, type.id);
    return { size: type.size, label: type.label, sent: sentQty, returned: returnedQty, pending: sentQty - returnedQty };
  });
}

export async function buildReport(p: ReportParams, user: { role: Role; name: string }): Promise<Report> {
  // O corte é imposto no servidor, inclusive quando a chamada não vem da interface.
  p = { ...p, from: p.from && p.from > OFFICIAL_START ? p.from : OFFICIAL_START };
  const meta = REPORT_TYPES.find(t => t.id === p.type)!;
  if (meta.personal && user.role === "CONSULTA") throw new ReportError("Seu perfil não tem acesso a relatórios com dados pessoais de pacientes.", 403);
  const stamp = todayStr().replaceAll("-", "");
  const base = { period: periodLabel(p.from, p.to), filters: filtersLabel(p) };

  if (p.type === "abastecimento") {
    const rows = await db.stockMovement.findMany({ where: stockWhere(p, ["ABASTECIMENTO"], true), orderBy: ORDER, take: LIMIT, include: { cylinderType: true, receipt: true } });
    const q = (r: (typeof rows)[number], s: string) => (r.cylinderType.size === s ? r.quantity : "");
    const tot = (s: string) => sum(rows.filter(r => r.cylinderType.size === s).map(r => r.quantity));
    return { ...base, title: "CONTROLE DE ABASTECIMENTO DE OXIGÊNIO", filename: `controle-abastecimento-${stamp}`,
      blocks: [{ columns: [{ header: "Data", width: 50 }, { header: "Quem recebeu", width: "*" }, { header: "P", width: 26, align: "center" }, { header: "M", width: 26, align: "center" }, { header: "G", width: 26, align: "center" }, { header: "Total", width: 34, align: "right" }, { header: "Observações", width: "*" }],
        rows: rows.map(r => [fmtDate(r.occurredAt), r.responsibleName, q(r, "P"), q(r, "M"), q(r, "G"), r.quantity, dash(r.notes)]),
        totals: ["Total", "", tot("P"), tot("M"), tot("G"), sum(rows.map(r => r.quantity)), ""], note: limitNote(rows.length) }],
      signatures: SIGNATURES, receipts: await receiptItems(rows) };
  }

  if (p.type === "domiciliar") {
    const rows = await db.stockMovement.findMany({ where: stockWhere(p, ["ENTREGA_DOMICILIAR", "RECOLHIMENTO_DOMICILIAR", "SUBSTITUICAO_DOMICILIAR"], true), orderBy: ORDER, take: LIMIT,
      include: { cylinderType: true, patient: { select: { fullName: true, address: true, neighborhood: true, village: true, flowLpm: true } } } });
    const beds = await bedHistory(p);
    const patients = await db.patient.findMany({
      where: {
        id: p.patient,
        neighborhood: p.bairro ? { contains: p.bairro, mode: "insensitive" } : undefined,
        village: p.povoado ? { contains: p.povoado, mode: "insensitive" } : undefined,
        OR: [...(p.size ? [] : [{ beds: { gt: 0 } }]), ...sizes.filter(size => !p.size || size === p.size).map(size => ({ [field(size)]: { gt: 0 } }))],
      },
      select: { fullName: true, address: true, beds: true, cylinderP: true, cylinderM: true, cylinderG: true },
      orderBy: { fullName: "asc" },
    });
    const swaps = sum(rows.filter(r => r.operation === "SUBSTITUICAO_DOMICILIAR").map(r => r.quantity));
    const ent = sum(rows.filter(r => r.operation === "ENTREGA_DOMICILIAR").map(r => r.quantity));
    const rec = sum(rows.filter(r => r.operation === "RECOLHIMENTO_DOMICILIAR").map(r => r.quantity));
    return { ...base, landscape: true, title: "EQUIPAMENTOS EM DOMICÍLIO", filename: `controle-domiciliar-${stamp}`,
      blocks: [{ heading: "CILINDROS", columns: [{ header: "Data", width: 50 }, { header: "Nome do paciente", width: 120 }, { header: "Endereço", width: 120 }, { header: "Bairro", width: 62 }, { header: "Povoado", width: 62 }, { header: "Operação", width: 62 }, { header: "Tipo", width: 26, align: "center" }, { header: "Qtd.", width: 26, align: "right" }, { header: "Fluxo informado", width: 52 }, { header: "Responsável", width: 76 }, { header: "Assinatura", width: "*" }],
        rows: rows.map(r => [fmtDate(r.occurredAt), r.patient?.fullName ?? "—", dash(r.patient?.address), dash(r.patient?.neighborhood), dash(r.patient?.village),
          r.operation === "ENTREGA_DOMICILIAR" ? "Entrega" : r.operation === "SUBSTITUICAO_DOMICILIAR" ? "Substituição" : "Recolhimento", r.cylinderType.size, r.quantity, dash(r.patient?.flowLpm), r.responsibleName, ""]),
        note: [`Total entregue: ${ent} · Total recolhido: ${rec} · Substituições: ${swaps}.`, "Fluxo informado: valor do cadastro do paciente.", limitNote(rows.length)].filter(Boolean).join(" ") },
        ...(!p.size ? [{
          heading: "CAMAS HOSPITALARES",
          columns: [{ header: "Data e hora", width: 90 }, { header: "Paciente" }, { header: "Endereço" },
            { header: "Operação", width: 68 }, { header: "Qtd.", width: 32 }, { header: "Responsável" }, { header: "Assinatura" }],
          rows: beds.map(m => [fmtDateTime(m.occurredAt), m.patient.fullName, m.patient.address,
            m.delta > 0 ? "Entrega" : "Devolução", Math.abs(m.delta), m.responsibleName, ""]),
          note: limitNote(beds.length),
        }] : []),
        { heading: "POSIÇÃO ATUAL POR PACIENTE", columns: [{ header: "Paciente", width: "*" }, { header: "Endereço", width: "*" },
            ...sizes.map(header => ({ header, width: 42, align: "right" as const })), { header: "Camas", width: 52, align: "right" }],
          rows: patients.map(patient => [patient.fullName, patient.address, ...sizes.map(size => patient[field(size)]), patient.beds]),
          totals: ["Total", "", ...sizes.map(size => sum(patients.map(patient => patient[field(size)]))), sum(patients.map(patient => patient.beds))],
          note: "Todas as categorias dos pacientes com vínculo atual. Período e responsável se aplicam apenas às movimentações." }],
      signatures: SIGNATURES };
  }

  if (p.type === "trocas") {
    const [rows, pend] = await Promise.all([
      db.stockMovement.findMany({ where: stockWhere(p, ["ENVIO_FORNECEDOR", "RETORNO_FORNECEDOR"], true), orderBy: ORDER, take: LIMIT, include: { cylinderType: true, receipt: true } }),
      reportPendingBySize(p)]);
    const pf = p.size ? pend.filter(x => x.size === p.size) : pend;
    return { ...base, title: "TROCAS DE CILINDROS COM O FORNECEDOR", filename: `trocas-fornecedor-${stamp}`,
      blocks: [
        { heading: "MOVIMENTAÇÕES DO PERÍODO", columns: [{ header: "Data", width: 55 }, { header: "Operação", width: "*" }, { header: "Tipo", width: 30, align: "center" }, { header: "Qtd.", width: 34, align: "right" }, { header: "Responsável", width: "*" }, { header: "Observações", width: "*" }],
          rows: rows.map(r => [fmtDate(r.occurredAt), r.operation === "ENVIO_FORNECEDOR" ? "Envio de vazios" : "Retorno de cheios", r.cylinderType.size, r.quantity, r.responsibleName, dash(r.notes)]), note: limitNote(rows.length) },
        { heading: "VAZIOS COM O FORNECEDOR (pendentes de troca)", columns: [{ header: "Categoria", width: "*" }, { header: "Enviados", width: 70, align: "right" }, { header: "Recebidos", width: 70, align: "right" }, { header: "Pendente", width: 70, align: "right" }],
          rows: pf.map(x => [x.label, x.sent, x.returned, x.pending]), totals: ["Total pendente", sum(pf.map(x => x.sent)), sum(pf.map(x => x.returned)), sum(pf.map(x => x.pending))] }],
      signatures: SIGNATURES, receipts: await receiptItems(rows.filter(r => r.operation === "RETORNO_FORNECEDOR")) };
  }

  if (p.type === "inventario") {
    return { title: "INVENTÁRIO GERAL DE OXIGÊNIO", period: `Data de referência: ${fmtDateTime(new Date())} (posição atual do estoque)`, filename: `inventario-oxigenio-${stamp}`,
      blocks: await inventoryBlocks(), signatures: SIGNATURES };
  }

  if (p.type === "fluxometros") {
    const [f, rows] = await Promise.all([flowmeterSummary(), db.flowmeterMovement.findMany({ where: flowWhere(p, true), orderBy: ORDER, take: LIMIT })]);
    return { ...base, filters: p.responsible ? `Responsável: ${p.responsible}` : undefined, title: "CONTROLE DE FLUXÔMETROS", filename: `controle-fluxometros-${stamp}`,
      blocks: [
        { heading: "SITUAÇÃO ATUAL", columns: [{ header: "Localização", width: "*" }, { header: "Quantidade", width: 110, align: "right" }], rows: [["Hospital (disponíveis)", f.hospital], ["Domicílio", f.domicilio], ["Enfermarias", f.enfermarias], ["Máquinas de intubação", f.maquinas + f.maquinasIntub], ["Nos locais internos (setores)", f.locais]], totals: ["Total cadastrado", f.total] },
        { heading: "MOVIMENTAÇÕES DO PERÍODO", columns: [{ header: "Data", width: 50 }, { header: "Operação", width: "*" }, { header: "Qtd.", width: 30, align: "right" }, { header: "De → Para", width: "*" }, { header: "Responsável", width: "*" }, { header: "Observações", width: "*" }],
          rows: rows.map(r => [fmtDate(r.occurredAt), FM_OP_LABEL[r.operation], r.quantity, `${r.fromLocation ? FM_LOC_LABEL[r.fromLocation] : "—"} → ${r.toLocation ? FM_LOC_LABEL[r.toLocation] : "—"}`, r.responsibleName, dash(r.notes)]),
          note: limitNote(rows.length) }],
      signatures: SIGNATURES };
  }

  if (p.type === "movimentacoes") {
    const [sm, fm, lf, beds] = await Promise.all([
      db.stockMovement.findMany({ where: stockWhere(p, ALL_OPS, false), orderBy: ORDER, take: LIMIT,
        include: { cylinderType: true, fromLocation: true, toLocation: true, patient: { select: { fullName: true } } } }),
      p.size || p.supplier || p.patient || p.bairro || p.povoado || p.local ? Promise.resolve([]) : db.flowmeterMovement.findMany({ where: flowWhere(p, false), orderBy: ORDER, take: LIMIT }),
      p.size || p.supplier || p.patient || p.bairro || p.povoado ? Promise.resolve([]) : db.flowmeterLocationMovement.findMany({ where: lfWhere(p), orderBy: ORDER, take: LIMIT, include: { fromLocation: true, toLocation: true } }), bedHistory(p)]);
    const personal = user.role !== "CONSULTA";
    const status = (s: string, rev: string | null) => (rev ? "Estorno" : s === "ESTORNADA" ? "Estornada" : "Confirmada");
    const all = [
      ...beds.map(m => ({ at: m.occurredAt, c: m.occurredAt, cells: [
        fmtDateTime(m.occurredAt), "Camas", m.delta > 0 ? "Entrega" : "Devolução", "—", Math.abs(m.delta),
        m.delta > 0 ? "Hospital → Domicílio" : "Domicílio → Hospital", personal ? m.patient.fullName : "—",
        m.responsibleName, "Confirmada",
      ] as Cell[] })),
      ...sm.map(m => ({ at: m.occurredAt, c: m.createdAt, cells: [fmtDate(m.occurredAt), "Cilindros", OP_LABEL[m.operation], m.cylinderType.size, m.quantity, `${loc(m.fromLocation, m.fromCondition)} → ${loc(m.toLocation, m.toCondition)}`, personal ? (m.patient?.fullName ?? m.supplier ?? "—") : (m.supplier ?? "—"), m.responsibleName, status(m.status, m.reversalOfId)] as Cell[] })),
      ...fm.map(m => ({ at: m.occurredAt, c: m.createdAt, cells: [fmtDate(m.occurredAt), "Fluxômetros", FM_OP_LABEL[m.operation], "—", m.quantity, `${m.fromLocation ? FM_LOC_LABEL[m.fromLocation] : "—"} → ${m.toLocation ? FM_LOC_LABEL[m.toLocation] : "—"}`, "—", m.responsibleName, status(m.status, m.reversalOfId)] as Cell[] })),
      ...lf.map(m => ({ at: m.occurredAt, c: m.createdAt, cells: [fmtDate(m.occurredAt), "Fluxômetros (local)", LOCAL_FLOW_OP_LABEL[m.operation], "—", m.quantity,
        `${m.fromLocation ? LOC_LABEL[m.fromLocation.code] : "Estoque central"} → ${m.toLocation ? LOC_LABEL[m.toLocation.code] : (m.operation === "RETIRADA" ? "Baixa" : "Estoque central")}`, FM_KIND_LABEL[m.kind], m.responsibleName, "Confirmada"] as Cell[] })),
    ].sort((a, b) => a.at.getTime() - b.at.getTime() || a.c.getTime() - b.c.getTime());
    return { ...base, landscape: true, title: "HISTÓRICO DE MOVIMENTAÇÕES", filename: `historico-movimentacoes-${stamp}`,
      blocks: [{ columns: [{ header: "Data", width: 50 }, { header: "Registro", width: 56 }, { header: "Operação", width: 130 }, { header: "Tipo", width: 28, align: "center" }, { header: "Qtd.", width: 30, align: "right" }, { header: "De → Para", width: 150 }, { header: "Fornecedor / Paciente", width: 100 }, { header: "Responsável", width: "*" }, { header: "Situação", width: 56 }],
        rows: all.map(a => a.cells), note: "Movimentações estornadas e seus estornos aparecem para rastreabilidade e se anulam no saldo." + (limitNote(Math.max(sm.length, fm.length, lf.length, beds.length)) ? " " + limitNote(Math.max(sm.length, fm.length, lf.length, beds.length)) : "") }],
      signatures: SIGNATURES };
  }

  if (p.type === "localizacao") {
    const linked = await db.patient.aggregate({ _sum: { cylinderP: true, cylinderM: true, cylinderG: true, beds: true } });
    const codes = p.local ? [p.local] : INTERNAL_CODES;
    const where = { location: { code: { in: codes } } };
    const [bal, fs, machines] = await Promise.all([
      db.stockBalance.findMany({ where, include: { location: { select: { code: true } }, cylinderType: { select: { size: true } } } }),
      db.flowmeterStock.findMany({ where, include: { location: { select: { code: true } } } }),
      db.machine.findMany({ where, orderBy: { name: "asc" }, include: { location: { select: { code: true } }, items: true } }),
    ]);
    const has = (c: string) => bal.some(x => x.location.code === c && x.quantity > 0) || fs.some(x => x.location.code === c && x.quantity > 0) || machines.some(mq => mq.location.code === c);
    const locs = ALL_INTERNAL_LOCATIONS.filter(l => codes.includes(l.code) && (!LEGACY_CODES.includes(l.code) || has(l.code))); // local antigo só aparece com saldo
    const pmg = (code: string, cond: string) => ["P", "M", "G"].map(sz => sum(bal.filter(x => x.location.code === code && x.condition === cond && x.cylinderType.size === sz).map(x => x.quantity))).join(" / ");
    const fq = (code: string, k: string) => fs.find(x => x.location.code === code && x.kind === k)?.quantity ?? 0;
    return { title: "EQUIPAMENTOS POR LOCAL", period: `Posição em ${fmtDateTime(new Date())}`, filters: filtersLabel(p), filename: `equipamentos-por-local-${stamp}`,
      blocks: [
        { heading: "CILINDROS E FLUXÔMETROS POR LOCAL",
          columns: [{ header: "Local", width: "*" }, { header: "Cheios (P / M / G)", align: "center" }, { header: "Vazios (P / M / G)", align: "center" }, { header: "Indisp.", width: 38, align: "right" }, { header: "Fluxôm. comuns", width: 50, align: "right" }, { header: "Fluxôm. intub.", width: 50, align: "right" }, { header: "Máquinas", width: 44, align: "right" }],
          rows: locs.map(l => [l.name, pmg(l.code, "CHEIO"), pmg(l.code, "VAZIO"), sum(bal.filter(x => x.location.code === l.code && x.condition === "INDISPONIVEL").map(x => x.quantity)), fq(l.code, "COMUM"), fq(l.code, "INTUBACAO"), machines.filter(m => m.location.code === l.code).length]),
          note: "Itens dentro de máquinas de intubação aparecem na lista abaixo e não são contados nas colunas de cilindros e fluxômetros do local." + (p.local ? "" : " Vinculados a pacientes em domicílio (P / M / G): " + sizes.map(size => linked._sum[field(size)] ?? 0).join(" / ") + " · Camas: " + (linked._sum.beds ?? 0)) },
        { heading: "MÁQUINAS DE INTUBAÇÃO POR LOCAL", columns: [{ header: "Local", width: "*" }, { header: "Máquina", width: "*" }, { header: "Identificação", width: 80 }, { header: "Itens na máquina", width: "*" }],
          rows: machines.map(m => [LOC_LABEL[m.location.code] ?? m.location.code, m.name, dash(m.code), m.items.filter(i => i.quantity > 0).map(i => `${MACHINE_KIND_SHORT[i.kind]}: ${i.quantity}`).join(" · ") || "—"]) }],
      signatures: SIGNATURES };
  }

  // consolidado
  const [inv, g, fg, pend, ativos] = await Promise.all([
    inventoryBlocks(),
    db.stockMovement.groupBy({ by: ["operation"], where: stockWhere(p, ALL_OPS, true), _sum: { quantity: true }, _count: { _all: true } }),
    db.flowmeterMovement.groupBy({ by: ["operation"], where: flowWhere(p, true), _sum: { quantity: true }, _count: { _all: true } }),
    reportPendingBySize(p), db.patient.count({ where: { status: "ATIVO", startDate: { gte: new Date(`${OFFICIAL_START}${REPORT_TIME_ZONE_OFFSET}`) } } })]);
  const pf = pend.filter(x => x.pending !== 0);
  return { ...base, title: "RELATÓRIO CONSOLIDADO DO PERÍODO", filename: `consolidado-periodo-${stamp}`,
    blocks: [
      { ...inv[0], heading: "POSIÇÃO ATUAL — CILINDROS" }, { ...inv[1], heading: "POSIÇÃO ATUAL — FLUXÔMETROS", note: `Pacientes ativos em acompanhamento domiciliar: ${ativos}.` },
      { heading: "MOVIMENTAÇÕES DO PERÍODO — CILINDROS", columns: [{ header: "Operação", width: "*" }, { header: "Registros", width: 70, align: "right" }, { header: "Quantidade", width: 80, align: "right" }],
        rows: g.map(x => [OP_LABEL[x.operation], x._count._all, x._sum.quantity ?? 0]) },
      { heading: "MOVIMENTAÇÕES DO PERÍODO — FLUXÔMETROS", columns: [{ header: "Operação", width: "*" }, { header: "Registros", width: 70, align: "right" }, { header: "Quantidade", width: 80, align: "right" }],
        rows: fg.map(x => [FM_OP_LABEL[x.operation], x._count._all, x._sum.quantity ?? 0]) },
      { heading: "TROCAS PENDENTES COM O FORNECEDOR", columns: [{ header: "Categoria", width: "*" }, { header: "Pendente", width: 80, align: "right" }], rows: pend.map(x => [x.label, x.pending]), totals: ["Total pendente", sum(pend.map(x => x.pending))] }],
    signatures: SIGNATURES };
}
