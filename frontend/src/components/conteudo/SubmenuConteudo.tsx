"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef } from "react";

export const itensSubmenuConteudo = [
  { href: "/professor/conteudo", label: "Trilha do curso" },
  { href: "/professor/conteudo/teste-de-nivel", label: "Teste de nível" },
  { href: "/professor/conteudo/pratica", label: "Prática livre" },
  { href: "/professor/conteudo/simulados", label: "Simulados" },
  { href: "/professor/conteudo/redacoes", label: "Propostas de redação" },
];

/** Qual item do submenu está ativo. As páginas de lição, módulo e teste de módulo são da trilha. */
export function itemSubmenuAtivo(pathname: string, tipoConjunto?: string) {
  const secoes = itensSubmenuConteudo.slice(1);
  const direto = secoes.find((i) => pathname.startsWith(i.href));
  if (direto) return direto.href;
  if (pathname.startsWith("/professor/conteudo/modalidades")) {
    const porTipo: Record<string, string> = {
      nivelamento: "/professor/conteudo/teste-de-nivel",
      pratica: "/professor/conteudo/pratica",
      simulado: "/professor/conteudo/simulados",
    };
    return (tipoConjunto && porTipo[tipoConjunto]) || "";
  }
  return "/professor/conteudo";
}

/** Submenu de Conteúdo: a trilha e as modalidades além dela. Faixa rolável no celular. */
export function SubmenuConteudo() {
  const pathname = usePathname() ?? "";
  const ativo = itemSubmenuAtivo(pathname);
  const ref = useRef<HTMLElement>(null);
  // No celular a faixa rola: traz o item ativo para a área visível
  useEffect(() => {
    const el = ref.current?.querySelector<HTMLElement>('[aria-current="page"]');
    if (el && ref.current) ref.current.scrollLeft = el.offsetLeft - ref.current.clientWidth / 2 + el.clientWidth / 2;
  }, [ativo]);
  return (
    <nav
      ref={ref}
      aria-label="Submenu de conteúdo"
      className="-mx-4 mb-6 flex gap-1.5 overflow-x-auto border-b border-line px-4 pb-3 [scrollbar-width:none] sm:mx-0 sm:px-0 [&::-webkit-scrollbar]:hidden"
    >
      {itensSubmenuConteudo.map((item) => {
        const atual = item.href === ativo;
        return (
          <Link
            key={item.href}
            href={item.href}
            aria-current={atual ? "page" : undefined}
            className={`flex min-h-[40px] shrink-0 items-center whitespace-nowrap rounded-full px-3.5 text-sm font-semibold transition-colors ${
              atual ? "bg-accent-soft text-accent-strong" : "text-ink-soft hover:bg-gray-100 hover:text-ink"
            }`}
          >
            {item.label}
          </Link>
        );
      })}
    </nav>
  );
}
