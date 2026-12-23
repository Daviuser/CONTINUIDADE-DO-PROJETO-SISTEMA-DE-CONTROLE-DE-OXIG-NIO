"use client";
import { Children, useState, type ReactNode } from "react";
import { Icon } from "@/components/Icon";

const normalize = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();

export function LocationSearch({ names, children }: { names: string[]; children: ReactNode }) {
  const [query, setQuery] = useState("");
  const term = normalize(query.trim());
  const matches = Children.toArray(children).filter((_, i) => normalize(names[i]).includes(term));
  return <>
    <label className="relative block">
      <Icon name="search" className="pointer-events-none absolute left-4 top-1/2 h-5 w-5 -translate-y-1/2 text-slate-500" />
      <input type="search" placeholder="Buscar setor ou local" aria-label="Buscar setor ou local"
        className="w-full pl-12 pr-16" value={query} onChange={e => setQuery(e.target.value)} />
      <span aria-live="polite" className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-xs font-semibold tabular-nums text-slate-500">{matches.length}/{names.length}</span>
    </label>
    <div className="locations stagger grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
      {matches.length ? matches : <p role="status" className="card empty-state col-span-full">Nenhum local encontrado.</p>}
    </div>
  </>;
}
