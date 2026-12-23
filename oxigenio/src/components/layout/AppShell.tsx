"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef } from "react";
import { Icon } from "@/components/Icon";
import { SubmitButton } from "@/components/ui/SubmitButton";
import { BrandLogo } from "@/components/BrandLogo";

export type NavGroup = { title: string; items: { href: string; label: string; icon: string }[] };
const ROLE: Record<string, string> = { ADMIN: "Administrador", OPERADOR: "Operador", CONSULTA: "Consulta" };

export function AppShell({ user, groups, today, logoutAction, children }: {
  user: { name: string; role: string }; groups: NavGroup[]; today: string; logoutAction: () => Promise<void>; children: React.ReactNode }) {
  const path = usePathname();
  const drawer = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const wide = matchMedia("(min-width: 1024px)");
    const close = () => drawer.current?.close();
    close();
    wide.addEventListener("change", close);
    return () => wide.removeEventListener("change", close);
  }, [path]);
  const links = groups.flatMap(group => group.items);
  const shortcuts = ["/localizacao", "/dashboard", "/cilindros", "/pacientes"]
    .flatMap(href => links.filter(item => item.href === href));
  const active = (href: string) => path === href || path.startsWith(href + "/");
  const selected = links.find(item => active(item.href));
  const navigation = (
        <nav className="min-h-0 flex-1 space-y-4 overflow-y-auto px-3 py-4">
          {groups.map(g => (
            <div key={g.title}>
              <p className="px-3 pb-1.5 text-[0.68rem] font-semibold uppercase tracking-wider text-slate-500">{g.title}</p>
              <ul className="space-y-0.5">
                {g.items.map(it => {
                  const current = active(it.href);
                  return (
                    <li key={it.href}>
                      <Link href={it.href} onClick={() => drawer.current?.close()} aria-current={current ? "page" : undefined}
                        className="nav-link">
                        <Icon name={it.icon} />
                        {it.label}
                        {current && <Icon name="next" className="ml-auto h-4 w-4" />}
                      </Link>
                    </li>);
                })}
              </ul>
            </div>))}
        </nav>
  );
  const initials = user.name.split(" ").filter(Boolean).map(s => s[0]).slice(0, 2).join("").toUpperCase();

  const profile = (
    <div className="profile">
      <span className="avatar" aria-hidden="true">{initials}</span>
      <div className="min-w-0">
        <p className="truncate text-sm font-semibold" title={user.name}>{user.name}</p>
        <p className="text-xs text-slate-500">{ROLE[user.role] ?? user.role}</p>
      </div>
      <form action={logoutAction} className="ml-auto">
        <SubmitButton icon="logout" pendingText="Saindo…" className="btn btn-secondary sign-out">Sair</SubmitButton>
      </form>
    </div>
  );

  return (
    <div className="min-h-screen lg:flex">
      <a href="#conteudo" className="sr-only focus:not-sr-only focus:fixed focus:left-3 focus:top-3 focus:z-50 focus:rounded-lg focus:bg-white focus:px-4 focus:py-2 focus:text-sm focus:font-semibold focus:shadow-pop">Ir para o conteúdo</a>
      <aside className="sidebar sticky top-0 hidden h-dvh w-64 shrink-0 flex-col border-r bg-white lg:flex" aria-label="Navegação principal">
        <div className="border-b px-5 py-5"><BrandLogo className="w-full" /></div>
        {navigation}
        <p className="border-t px-5 py-4 text-xs text-slate-500">Hospital Municipal de Santaluz</p>
      </aside>
      <dialog ref={drawer} aria-label="Menu principal" className="drawer" onClick={event => {
        if (event.target === event.currentTarget && event.clientX > event.currentTarget.getBoundingClientRect().right) drawer.current?.close();
      }}>
        <div className="flex items-center justify-between gap-3 border-b p-4">
          <BrandLogo className="min-w-0 flex-1 max-w-52" />
          <button className="btn btn-secondary" onClick={() => drawer.current?.close()} aria-label="Fechar menu"><Icon name="x" /></button>
        </div>
        {navigation}
        {profile}
      </dialog>
      <div className="min-w-0 flex-1">
        <header className="app-bar sticky top-0 z-20 flex items-center justify-between gap-3 border-b bg-white">
          <div className="flex min-w-0 items-center gap-3">
            <button onClick={() => drawer.current?.showModal()} className="menu-trigger lg:hidden" aria-label="Abrir menu" aria-haspopup="dialog"><Icon name="menu" /></button>
            <div className="min-w-0 lg:hidden">
              <p className="text-xs font-semibold tracking-wide text-verde-700">HMPES · Oxigênio</p>
              <p className="truncate text-sm font-semibold">{selected?.label ?? "Menu"}</p>
            </div>
            <Icon name="calendar" className="hidden h-5 w-5 text-verde-700 lg:block" />
            <p className="hidden text-sm text-slate-600 first-letter:uppercase lg:block">{today}</p>
          </div>
          {profile}
        </header>
        <main id="conteudo" tabIndex={-1} className="outline-none mx-auto w-full max-w-7xl space-y-6 p-4 md:p-8">{children}</main>
        <nav aria-label="Atalhos" className="dock fixed inset-x-0 bottom-0 z-20 flex border-t bg-white lg:hidden">
          {shortcuts.map(item => (
            <Link key={item.href} href={item.href} aria-current={active(item.href) ? "page" : undefined}>
              <Icon name={item.icon} />{item.label}
            </Link>
          ))}
          <button className={shortcuts.some(item => active(item.href)) ? undefined : "dock-selected"} onClick={() => drawer.current?.showModal()} aria-haspopup="dialog"><Icon name="menu" />Menu</button>
        </nav>
      </div>
    </div>
  );
}
