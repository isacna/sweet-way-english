"use client";

import { Children, useEffect, useRef, useState } from "react";
import s from "./TelasInicio.module.css";

/**
 * Home em telas de altura inteira, uma embaixo da outra: a rolagem (dedo, roda do mouse, teclas ↑ ↓) encaixa em cada
 * tela. Os pontos à direita mostram em qual tela a pessoa está e levam direto a qualquer uma; antes da última tela, uma
 * seta convida a descer. Todo o texto das telas sai no HTML do servidor (busca e leitores de tela leem tudo).
 */
export function TelasInicio({ rotulos, children }: { rotulos: string[]; children: React.ReactNode }) {
  const trilho = useRef<HTMLDivElement>(null);
  const [atual, setAtual] = useState(0);
  const telas = Children.toArray(children);

  const ir = (i: number) => {
    const el = trilho.current;
    if (!el) return;
    const alvo = Math.max(0, Math.min(telas.length - 1, i));
    const reduzido = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    el.scrollTo({ top: alvo * el.clientHeight, behavior: reduzido ? "auto" : "smooth" });
  };

  // Teclado: ↓ / PageDown / espaço descem uma tela, ↑ / PageUp sobem; Home e End vão às pontas. Não interfere
  // quando o foco está num campo, botão ou link (espaço e setas têm outro uso ali).
  useEffect(() => {
    const aoTeclar = (e: KeyboardEvent) => {
      const el = trilho.current;
      if (!el || e.defaultPrevented || e.altKey || e.ctrlKey || e.metaKey) return;
      const alvo = e.target as HTMLElement | null;
      if (alvo?.closest("input, textarea, select, button, a, [contenteditable]")) return;
      const passo: Record<string, number> = { ArrowDown: 1, PageDown: 1, " ": 1, ArrowUp: -1, PageUp: -1 };
      const total = el.children.length;
      const agora = Math.round(el.scrollTop / Math.max(1, el.clientHeight));
      let destino: number | null = null;
      if (e.key === "Home") destino = 0;
      else if (e.key === "End") destino = total - 1;
      else if (passo[e.key] !== undefined) destino = agora + (e.shiftKey && e.key === " " ? -1 : passo[e.key]);
      if (destino === null) return;
      e.preventDefault();
      const reduzido = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      const alvoTela = Math.max(0, Math.min(total - 1, destino));
      el.scrollTo({ top: alvoTela * el.clientHeight, behavior: reduzido ? "auto" : "smooth" });
    };
    document.addEventListener("keydown", aoTeclar);
    return () => document.removeEventListener("keydown", aoTeclar);
  }, []);

  useEffect(() => {
    const el = trilho.current;
    if (!el) return;
    let quadro = 0;
    const aoRolar = () => {
      cancelAnimationFrame(quadro);
      quadro = requestAnimationFrame(() => setAtual(Math.round(el.scrollTop / Math.max(1, el.clientHeight))));
    };
    el.addEventListener("scroll", aoRolar, { passive: true });
    return () => {
      el.removeEventListener("scroll", aoRolar);
      cancelAnimationFrame(quadro);
    };
  }, []);

  return (
    <>
      <div ref={trilho} className={s.trilho}>
        {telas.map((tela, i) => (
          <section key={i} className={s.tela} aria-label={rotulos[i]}>
            {tela}
          </section>
        ))}
      </div>

      <nav className={s.pontos} aria-label="Telas do início">
        {telas.map((_, i) => (
          <button
            key={i}
            type="button"
            className={s.ponto}
            aria-label={rotulos[i]}
            aria-current={atual === i ? "true" : undefined}
            onClick={() => ir(i)}
          />
        ))}
        {atual < telas.length - 1 && (
          <button type="button" className={s.descer} aria-label="Próxima tela" onClick={() => ir(atual + 1)}>
            <svg
              viewBox="0 0 24 24"
              aria-hidden
              fill="none"
              stroke="currentColor"
              strokeWidth="2.2"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <path d="m6 9 6 6 6-6" />
            </svg>
          </button>
        )}
      </nav>
    </>
  );
}
