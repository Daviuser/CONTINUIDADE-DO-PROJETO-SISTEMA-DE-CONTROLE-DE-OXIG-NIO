import { Icon } from "@/components/Icon";
import { CountUp } from "@/components/ui/CountUp";
const tones = {
  brand: "bg-verde-50 text-verde-700",
  warn: "bg-laranja-50 text-laranja-600",
  neutral: "bg-slate-50 text-slate-600",
};
export function Stat({ label, value, icon, tone = "brand", hint }: { label: string; value: number; icon: string; tone?: keyof typeof tones; hint?: string }) {
  return (
    <div className="card metric">
      <span className={"grid h-9 w-9 shrink-0 place-items-center rounded-xl " + tones[tone]}><Icon name={icon} className="h-5 w-5" /></span>
      <div className="min-w-0">
        <p className="text-sm font-medium text-slate-600">{label}</p>
        <p className="mt-0.5 font-display text-[1.7rem] font-extrabold leading-none tabular-nums text-grafite-900"><CountUp value={value} /></p>
        {hint && <p className="mt-1 text-xs text-slate-600">{hint}</p>}
      </div>
    </div>
  );
}
