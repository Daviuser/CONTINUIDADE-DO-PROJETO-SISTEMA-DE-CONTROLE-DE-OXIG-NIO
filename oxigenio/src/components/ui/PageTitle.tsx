import { Icon } from "@/components/Icon";

export function PageTitle({ icon, children }: { icon: string; children: React.ReactNode }) {
  return (
    <h1 className="flex items-center gap-3">
      <span className="hidden h-11 w-11 shrink-0 place-items-center rounded-xl bg-verde-50 text-verde-700 sm:grid">
        <Icon name={icon} className="h-6 w-6" />
      </span>
      <span className="min-w-0">{children}</span>
    </h1>
  );
}
