import Image from "next/image";
import { BrandLogo } from "@/components/BrandLogo";

export function AuthShell({ children }: { children: React.ReactNode }) {
  return (
    <main className="auth-shell">
      <div className="auth-frame page-enter">
        <picture>
          <source media="(max-width: 767px)" srcSet="/brand/banner.webp" width="1774" height="887" />
          <Image unoptimized loading="eager" fetchPriority="high" src="/brand/painel.webp"
            width={1122} height={1402} alt="Oxigênio HMPES" />
        </picture>
        <section className="auth-panel">
          <BrandLogo className="mb-8 hidden w-full max-w-72 md:block" />
          {children}
          <BrandLogo className="mx-auto mt-5 w-52 md:hidden" />
        </section>
      </div>
    </main>
  );
}
