import type { Metadata } from "next";
import Link from "next/link";
import { BrandMark } from "@/components/BrandMark";
import { TesteNivel } from "@/components/nivelamento/TesteNivel";

// Página pública e indexada (também no sitemap): é a porta de entrada de quem ainda não tem conta.
export const metadata: Metadata = {
  title: "Teste de nível de inglês grátis",
  description:
    "Descubra seu nível de inglês (A1 ou A2) em cerca de 15 minutos, sem cadastro, e veja em que módulo do curso Sweet Way English começar.",
  alternates: { canonical: "/teste-de-nivel" },
};

export default function TesteDeNivelPage() {
  return (
    <div className="bg-cotton flex min-h-dvh flex-col">
      <header className="mx-auto flex w-full max-w-3xl items-center justify-between gap-4 px-5 py-5 sm:px-8">
        <Link href="/" aria-label="Sweet Way English: página inicial" className="rounded-xl transition-opacity hover:opacity-85">
          <BrandMark />
        </Link>
        <span className="eyebrow text-ink-faint">Teste de nível</span>
      </header>
      <main className="mx-auto w-full max-w-3xl flex-1 px-4 pb-10 sm:px-8">
        <TesteNivel />
      </main>
    </div>
  );
}
