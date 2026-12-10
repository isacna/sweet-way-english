"use client";

import Link from "next/link";
import { AlarmClockOff } from "lucide-react";
import { FeedbackResultado } from "@/components/curso/FeedbackResultado";
import { BarraProgresso, classeBotao } from "@/components/curso/ui";
import { formatarResposta, respostaEmIngles } from "@/lib/curso";
import type { ItemConjunto, RevisaoSimulado, Secao } from "@/lib/modalidades";
import { SeloXp } from "./ui";

/** Itens agrupados pelas seções do simulado, na ordem das seções (seções desconhecidas no fim). */
export function agruparPorSecao(itens: ItemConjunto[], secoes: Secao[]): { secao: Secao; itens: ItemConjunto[] }[] {
  const ordenados = [...itens].sort((a, b) => a.ordem - b.ordem);
  const grupos = secoes
    .map((s) => ({ secao: s, itens: ordenados.filter((i) => i.secao === s.chave) }))
    .filter((g) => g.itens.length > 0);
  const conhecidas = new Set(secoes.map((s) => s.chave));
  for (const it of ordenados) {
    if (conhecidas.has(it.secao)) continue;
    let g = grupos.find((x) => x.secao.chave === it.secao);
    if (!g) {
      g = { secao: { chave: it.secao, titulo: it.secao }, itens: [] };
      grupos.push(g);
    }
    g.itens.push(it);
  }
  return grupos;
}

/** Número de cada item na ordem em que aparece na prova. */
export function numerarItens(grupos: { itens: ItemConjunto[] }[]) {
  return new Map(grupos.flatMap((g) => g.itens).map((it, i) => [it.id, i + 1]));
}

/** Resultado de um simulado: nota geral, por seção e a revisão de cada questão. Serve à entrega e ao histórico. */
export function ResultadoSimulado({ revisao, historico }: { revisao: RevisaoSimulado; historico?: boolean }) {
  const porId = new Map(revisao.resultados.map((r) => [r.itemId, r]));
  const grupos = agruparPorSecao(revisao.itens, revisao.secoes);
  const numeros = numerarItens(grupos);
  const certas = revisao.resultados.filter((r) => r.correto).length;
  const bom = revisao.percentual >= 80;

  return (
    <div className="space-y-6">
      <div
        className={`animate-pop-in rounded-[1.75rem] border-2 p-6 text-center sm:p-8 ${
          bom ? "border-success-bright/30 bg-gradient-to-b from-success-soft to-card" : "border-sun/40 bg-gradient-to-b from-sun-soft to-card"
        }`}
      >
        <p className="eyebrow text-ink-soft">{historico ? "Revisão do simulado" : "Simulado entregue"}</p>
        <p className={`mt-2 font-display text-5xl font-semibold ${bom ? "text-success-ink" : "text-sun-ink"}`}>
          {Math.round(revisao.percentual)}%
        </p>
        <p className="mt-2 text-sm text-ink-soft">
          {certas} de {revisao.resultados.length} questões certas
        </p>
        {revisao.noTempo === false && (
          <p className="mx-auto mt-4 flex max-w-md items-start gap-2 rounded-2xl bg-danger-soft p-3 text-left text-sm font-medium text-danger-ink" role="status">
            <AlarmClockOff className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
            <span>Entregue fora do tempo. A nota foi calculada, mas não vale XP.</span>
          </p>
        )}
        {revisao.xpGanho !== undefined && <SeloXp xp={revisao.xpGanho} />}

        {revisao.secoes.length > 0 && (
          <div className="mx-auto mt-6 max-w-md space-y-3 rounded-2xl bg-card/80 p-4 text-left ring-1 ring-line">
            {revisao.secoes.map((s) => (
              <div key={s.chave}>
                <div className="mb-1 flex justify-between gap-3 text-sm">
                  <span className="font-semibold text-ink">{s.titulo}</span>
                  <span className="font-semibold text-ink">{Math.round(s.percentual)}%</span>
                </div>
                <BarraProgresso
                  valor={s.percentual}
                  rotulo={`${s.titulo}: ${Math.round(s.percentual)}%`}
                  cor={s.percentual >= 80 ? "bg-success-bright" : s.percentual >= 50 ? "bg-sun" : "bg-danger-bright"}
                />
              </div>
            ))}
          </div>
        )}

        <div className="mx-auto mt-6 flex max-w-sm flex-col justify-center gap-2.5 sm:max-w-none sm:flex-row sm:gap-3">
          <Link href="/aluno/simulados" className={classeBotao("primario")}>
            Ver simulados
          </Link>
          <Link href="/aluno/praticar" className={classeBotao("secundario")}>
            Praticar
          </Link>
        </div>
      </div>

      <section aria-labelledby="revisao-simulado" className="space-y-4">
        <h2 id="revisao-simulado" className="text-xl font-semibold text-ink">
          Suas respostas
        </h2>
        {grupos.map(({ secao, itens }) => (
          <div key={secao.chave} className="space-y-3">
            <h3 className="font-semibold text-grape">{secao.titulo}</h3>
            <ol className="space-y-3">
              {itens.map((it) => {
                const r = porId.get(it.id);
                return (
                  <li key={it.id} className="card space-y-3 p-4">
                    <p className="break-words font-semibold text-ink">
                      <span className="mr-1 text-grape">{numeros.get(it.id)}.</span>
                      {it.enunciado}
                    </p>
                    {it.tipo === "mcq" && it.conteudo.texto && (
                      <details className="text-sm text-ink-soft">
                        <summary className="cursor-pointer">Ver o texto</summary>
                        <p className="mt-2 whitespace-pre-line" lang="en">
                          {it.conteudo.texto}
                        </p>
                      </details>
                    )}
                    {r ? (
                      <FeedbackResultado
                        resultado={r}
                        suaResposta={formatarResposta(it, revisao.respostas[String(it.id)])}
                        compacto
                        ouvir={respostaEmIngles(it)}
                      />
                    ) : (
                      <p className="text-sm text-ink-soft">Sem correção para este item.</p>
                    )}
                  </li>
                );
              })}
            </ol>
          </div>
        ))}
      </section>
    </div>
  );
}
