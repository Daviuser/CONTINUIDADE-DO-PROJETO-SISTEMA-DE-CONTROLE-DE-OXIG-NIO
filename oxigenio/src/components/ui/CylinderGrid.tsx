import { SIZES, SIZE_LABEL } from "@/lib/labels";

type Balance = { cylinderType: { size: string }; condition: string; quantity: number };
const conditions = [
  ["CHEIO", "Cheios", "bg-verde-50 text-verde-800"],
  ["VAZIO", "Vazios", "bg-orange-50 text-orange-900"],
  ["INDISPONIVEL", "Indisp.", "bg-slate-100 text-slate-700"],
];

export function CylinderGrid({ balances, detailed = false }: { balances: Balance[]; detailed?: boolean }) {
  const rows = conditions.map(([key, label, tone]) => {
    const values = SIZES.map(size => balances.reduce((n, b) =>
      b.condition === key && b.cylinderType.size === size ? n + b.quantity : n, 0));
    return { key, label, tone, values, total: values.reduce((a, b) => a + b, 0) };
  });
  return (
    <table className="cylinder-grid" aria-label="Cilindros por condição e tamanho">
      <thead><tr><th scope="col">Cilindros</th>
        {SIZES.map(size => <th scope="col" key={size}><abbr title={SIZE_LABEL[size]}>{size}</abbr></th>)}
        <th scope="col">Total</th>
      </tr></thead>
      <tbody>
        {rows.map(({ key, label, tone, values, total }) =>
          (detailed || key !== "INDISPONIVEL" || total > 0) && (
            <tr key={key} className={tone}>
              <th scope="row">{label}</th>
              {values.map((value, i) => <td key={SIZES[i]}>{value}</td>)}
              <td>{total}</td>
            </tr>
          ))}
        {detailed && <tr><th scope="row">Total</th>
          {SIZES.map((size, i) => <td key={size}>{rows.reduce((n, row) => n + row.values[i], 0)}</td>)}
          <td>{rows.reduce((n, row) => n + row.total, 0)}</td>
        </tr>}
      </tbody>
    </table>
  );
}
