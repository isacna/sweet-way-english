"use client";

import Link from "next/link";
import { ArrowLeft } from "lucide-react";

/** Link de volta + título das páginas de modalidades. */
export function CabecalhoModalidade({
  voltar,
  voltarRotulo,
  eyebrow,
  titulo,
  children,
}: {
  voltar: string;
  voltarRotulo: string;
  eyebrow?: string;
  titulo: string;
  children?: React.ReactNode;
}) {
  return (
    <div>
      <Link
        href={voltar}
        className="-ml-1 inline-flex min-h-[40px] items-center gap-1.5 rounded-xl px-1 text-sm font-medium text-ink-soft hover:text-ink"
      >
        <ArrowLeft className="h-4 w-4" aria-hidden />
        {voltarRotulo}
      </Link>
      {eyebrow && <p className="eyebrow mt-1 text-grape">{eyebrow}</p>}
      <h1 className="mt-1 break-words text-[1.75rem] font-semibold leading-tight text-ink sm:text-3xl">{titulo}</h1>
      {children}
    </div>
  );
}

/** Pílula pequena de informação (nível, tempo, situação). */
export function Etiqueta({
  children,
  tom = "neutro",
}: {
  children: React.ReactNode;
  tom?: "neutro" | "grape" | "sucesso" | "sol" | "perigo";
}) {
  const cor =
    tom === "grape"
      ? "bg-grape-soft text-grape"
      : tom === "sucesso"
        ? "bg-success-soft text-success-ink"
        : tom === "sol"
          ? "bg-sun-soft text-sun-ink"
          : tom === "perigo"
            ? "bg-danger-soft text-danger-ink"
            : "bg-gray-100 text-ink-soft";
  return (
    <span className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-semibold ${cor}`}>{children}</span>
  );
}

/** Mensagem de erro em linha. */
export function Erro({ texto }: { texto: string }) {
  if (!texto) return null;
  return (
    <p className="rounded-2xl bg-danger-soft px-4 py-3 text-sm font-medium text-danger-ink" role="alert">
      {texto}
    </p>
  );
}

/** Selo de XP ganho (mesmo visual do resultado do teste de módulo). */
export function SeloXp({ xp }: { xp: number }) {
  if (xp <= 0) return null;
  return (
    <p className="mt-4 inline-block rounded-full bg-sun px-4 py-1.5 font-display text-lg font-semibold text-gray-950 shadow-[0_3px_0_0_var(--color-sun-ink)]">
      +{xp} XP
    </p>
  );
}
