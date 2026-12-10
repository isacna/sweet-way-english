"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { iconesNav } from "./navIcons";

export const itensNavAluno: { href: string; label: string; icon: string }[] = [
  { href: "/aluno", label: "Painel", icon: "painel" },
  { href: "/aluno/curso", label: "Curso", icon: "curso" },
  { href: "/aluno/praticar", label: "Praticar", icon: "praticar" },
  { href: "/aluno/turmas", label: "Turmas", icon: "turmas" },
  { href: "/aluno/feedbacks", label: "Feedbacks", icon: "feedbacks" },
  { href: "/aluno/materiais", label: "Materiais", icon: "materiais" },
];
const navItems = itensNavAluno;

/** Telas de foco (lição, revisão, teste, prática, simulado, redação): sem barra inferior, para a barra de ação ficar livre. */
export function emModoFoco(pathname: string) {
  return /^\/aluno\/curso\/(licao|revisao|modulo)/.test(pathname) || /^\/aluno\/(praticar|simulados|redacao)\/\d+\/?$/.test(pathname);
}

/** Simulados e redação ficam dentro de "Praticar" na navegação. */
const prefixosPraticar = ["/aluno/praticar", "/aluno/simulados", "/aluno/redacao"];

/** Item da navegação do aluno ativo para o caminho atual. */
export function itemAlunoAtivo(href: string, pathname: string) {
  if (href === "/aluno") return pathname === "/aluno";
  if (href === "/aluno/praticar") return prefixosPraticar.some((p) => pathname.startsWith(p));
  return pathname.startsWith(href);
}

/** horizontal = cabeçalho no desktop; vertical = menu do perfil; bottom = barra inferior no mobile. */
export type StudentNavVariant = "horizontal" | "vertical" | "bottom";

export function StudentNav({
  variant = "horizontal",
}: {
  variant?: StudentNavVariant;
}) {
  const pathname = usePathname() ?? "";
  const ativo = (href: string) => itemAlunoAtivo(href, pathname);

  if (variant === "bottom") {
    if (emModoFoco(pathname)) return null;
    return (
      <nav
        aria-label="Navegação do aluno"
        className="pb-safe fixed inset-x-0 bottom-0 z-40 border-t border-line bg-card/90 px-1 pt-1.5 backdrop-blur-xl backdrop-saturate-150 md:hidden"
      >
        <ul className="mx-auto grid max-w-md grid-cols-6">
          {navItems.map((item) => {
            const Icone = iconesNav[item.icon];
            const isActive = ativo(item.href);
            return (
              <li key={item.href}>
                <Link
                  href={item.href}
                  aria-current={isActive ? "page" : undefined}
                  className={`group flex min-h-[52px] min-w-0 flex-col items-center justify-center gap-0.5 rounded-2xl px-0.5 text-[10.5px] font-semibold leading-tight tracking-[-0.01em] transition-colors ${
                    isActive ? "text-grape" : "text-ink-faint hover:text-ink"
                  }`}
                >
                  <span
                    className={`flex h-8 w-10 items-center justify-center rounded-full transition-colors ${
                      isActive ? "bg-grape-soft" : "group-hover:bg-gray-100"
                    }`}
                  >
                    <Icone className="h-5 w-5" strokeWidth={isActive ? 2.4 : 2} aria-hidden />
                  </span>
                  {/* 6 itens em telas de 320 a 390 px: o texto corta com reticências em vez de vazar */}
                  <span className="block max-w-full truncate">{item.label}</span>
                </Link>
              </li>
            );
          })}
        </ul>
      </nav>
    );
  }

  const vertical = variant === "vertical";
  return (
    <nav
      aria-label={vertical ? "Menu principal" : undefined}
      className={vertical ? "flex w-full flex-col py-1" : "flex items-center gap-1"}
    >
      {navItems.map((item) => {
        const Icone = iconesNav[item.icon];
        const isActive = ativo(item.href);
        return (
          <Link
            key={item.href}
            href={item.href}
            role={vertical ? "menuitem" : undefined}
            aria-current={isActive ? "page" : undefined}
            className={
              vertical
                ? `flex w-full items-center gap-3 px-4 py-3 text-sm font-medium transition-colors ${
                    isActive ? "bg-grape-soft text-grape" : "text-ink hover:bg-gray-50"
                  }`
                : `flex shrink-0 items-center gap-2 whitespace-nowrap rounded-full px-3.5 py-2 text-sm font-semibold transition-colors lg:px-4 ${
                    isActive ? "bg-grape-soft text-grape" : "text-ink-soft hover:bg-gray-100 hover:text-ink"
                  }`
            }
          >
            <Icone className="h-[18px] w-[18px]" strokeWidth={isActive ? 2.4 : 2} aria-hidden />
            {item.label}
          </Link>
        );
      })}
    </nav>
  );
}
