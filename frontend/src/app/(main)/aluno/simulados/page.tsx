"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { ChevronRight, Clock, ListChecks, Trophy } from "lucide-react";
import { Carregando, classeBotao } from "@/components/curso/ui";
import { CabecalhoModalidade, Erro, Etiqueta } from "@/components/modalidades/ui";
import { apiFetch } from "@/lib/api";
import { formatarDataHora, lerErroApi } from "@/lib/curso";
import type { SimuladoResumo } from "@/lib/modalidades";

function CartaoSimulado({ s }: { s: SimuladoResumo }) {
  // O servidor só devolve `emAndamento` dentro do prazo (com a tolerância)
  const emAndamento = !!s.emAndamento;
  return (
    <li className="card space-y-4 p-5 sm:p-6">
      <div className="flex flex-wrap items-center gap-1.5">
        <Etiqueta tom="grape">{s.nivel}</Etiqueta>
        {s.tempoLimiteMin !== null && (
          <Etiqueta>
            <Clock className="h-3.5 w-3.5" aria-hidden /> {s.tempoLimiteMin} min
          </Etiqueta>
        )}
        <Etiqueta>
          <ListChecks className="h-3.5 w-3.5" aria-hidden /> {s.totalItens} questões
        </Etiqueta>
        {s.melhorPercentual !== null && (
          <Etiqueta tom={s.melhorPercentual >= 80 ? "sucesso" : "sol"}>
            <Trophy className="h-3.5 w-3.5" aria-hidden /> Melhor: {Math.round(s.melhorPercentual)}%
          </Etiqueta>
        )}
        {emAndamento && <Etiqueta tom="perigo">Em andamento</Etiqueta>}
      </div>
      <div>
        <h2 className="font-display text-xl font-semibold text-ink">{s.titulo}</h2>
        {s.descricao && <p className="mt-1 text-sm text-ink-soft">{s.descricao}</p>}
        {s.secoes.length > 0 && (
          <p className="mt-2 text-sm text-ink-faint">Seções: {s.secoes.map((x) => x.titulo).join(" · ")}</p>
        )}
      </div>

      {s.tentativas.length > 0 && (
        <details className="group rounded-2xl bg-gray-50 ring-1 ring-line">
          <summary className="flex min-h-[44px] cursor-pointer items-center gap-2 px-4 text-sm font-semibold text-ink">
            <ChevronRight className="h-4 w-4 transition-transform group-open:rotate-90" aria-hidden />
            Histórico ({s.tentativas.length})
          </summary>
          <ul className="divide-y divide-line px-4 pb-2">
            {s.tentativas.map((t) => (
              <li key={t.id} className="flex flex-wrap items-center justify-between gap-2 py-2.5 text-sm">
                <span className="text-ink-soft">{formatarDataHora(t.finalizadaEm)}</span>
                <span className="flex items-center gap-2">
                  {t.percentual === null ? (
                    <Etiqueta>Não entregue</Etiqueta>
                  ) : (
                    <>
                      <span className="font-semibold text-ink">{Math.round(t.percentual)}%</span>
                      {t.noTempo === false && <Etiqueta tom="perigo">Fora do tempo</Etiqueta>}
                      <Link href={`/aluno/simulados/tentativa/${t.id}`} className="font-semibold text-grape hover:underline">
                        Revisar
                      </Link>
                    </>
                  )}
                </span>
              </li>
            ))}
          </ul>
        </details>
      )}

      <div className="flex justify-end">
        <Link href={`/aluno/simulados/${s.id}`} className={`${classeBotao("primario")} w-full sm:w-auto`}>
          {emAndamento ? "Continuar" : s.tentativas.length ? "Fazer de novo" : "Começar"}
        </Link>
      </div>
    </li>
  );
}

export default function SimuladosPage() {
  const [simulados, setSimulados] = useState<SimuladoResumo[] | null>(null);
  const [erro, setErro] = useState("");

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const res = await apiFetch("/curso/simulados");
        if (cancelled) return;
        if (!res.ok) {
          setErro(await lerErroApi(res, "Não foi possível carregar os simulados."));
          return;
        }
        const data: SimuladoResumo[] = await res.json();
        if (!cancelled) setSimulados(data);
      } catch {
        if (!cancelled) setErro("Não foi possível conectar ao servidor.");
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <CabecalhoModalidade voltar="/aluno/praticar" voltarRotulo="Praticar" eyebrow="Provas com tempo" titulo="Simulados">
        <p className="mt-2 text-ink-soft">
          Faça uma prova completa no formato de exame e veja como está em cada parte. O resultado não muda a sua trilha.
        </p>
      </CabecalhoModalidade>

      {erro ? (
        <Erro texto={erro} />
      ) : simulados === null ? (
        <Carregando texto="Carregando simulados…" />
      ) : simulados.length === 0 ? (
        <div className="card p-6 text-center text-ink-soft">Ainda não há simulados disponíveis. Volte em breve!</div>
      ) : (
        <ul className="space-y-4">
          {simulados.map((s) => (
            <CartaoSimulado key={s.id} s={s} />
          ))}
        </ul>
      )}
    </div>
  );
}
