"use client";

import { BedDouble } from "lucide-react";
import { useState } from "react";
import { inputCls } from "@/lib/ui";

export function BedField({ current, locked }: { current: number; locked: boolean }) {
  const [total, setTotal] = useState(current);
  const delta = total - current;
  return (
    <section id="camas" className="md:col-span-2 scroll-mt-24 rounded-xl border border-verde-200 bg-verde-50 p-3 grid gap-3 sm:grid-cols-[1fr_9rem] items-center">
      <div>
        <label htmlFor="beds" className="flex gap-2 items-center text-sm font-semibold">
          <BedDouble size={18} aria-hidden /> Camas hospitalares com o paciente
        </label>
        {!locked && <p key={total} aria-live="polite" className="page-enter text-sm mt-1">
          {!Number.isInteger(total) || total < 0 || total > 2147483647 ? "Informe um total inteiro válido." :
            delta ? (delta > 0 ? "Entrega" : "Devolução") + " ao salvar: " + Math.abs(delta) :
            "Informe o total após a entrega ou devolução. Para cadastrar só camas, deixe os cilindros em zero."}
        </p>}
      </div>
      <input id="beds" name="beds" type="number" min={0} max={2147483647} step={1} required
        readOnly={locked} defaultValue={current} onChange={event => setTotal(event.target.valueAsNumber)} className={inputCls} />
    </section>
  );
}
