import "./globals.css";
import type { Metadata, Viewport } from "next";
import { GeistSans } from "geist/font/sans";
import { Suspense } from "react";
import { NavProgress } from "@/components/NavProgress";

export const metadata: Metadata = { title: "Sistema de Controle de Oxigênio — Hospital Municipal de Santaluz" };
export const viewport: Viewport = { themeColor: "#1e7a2e", width: "device-width", initialScale: 1, viewportFit: "cover" };

export default function Root({ children }: { children: React.ReactNode }) {
  return <html lang="pt-BR" className={GeistSans.variable}><body><Suspense fallback={null}><NavProgress /></Suspense>{children}</body></html>;
}
