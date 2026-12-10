"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { ChevronRight } from "lucide-react";
import { Carregando } from "@/components/curso/ui";
import { CabecalhoModalidade, Erro, Etiqueta } from "@/components/modalidades/ui";
import { apiFetch } from "@/lib/api";
import { lerErroApi } from "@/lib/curso";
import type { PropostaResumo } from "@/lib/modalidades";

function SeloSituacao({ situacao, nota }: { situacao: PropostaResumo["situacao"]; nota: number | null }) {
  if (situacao === "rascunho") return <Etiqueta>Rascunho</Etiqueta>;
  if (situacao === "enviada") return <Etiqueta tom="sol">Aguardando correção</Etiqueta>;
  if (situacao === "corrigida") return <Etiqueta tom="sucesso">Corrigida{nota !== null ? ` · ${Math.round(nota)}%` : ""}</Etiqueta>;
  return null;
}

export default function RedacaoPage() {
  const [propostas, setPropostas] = useState<PropostaResumo[] | null>(null);
  const [erro, setErro] = useState("");

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const res = await apiFetch("/curso/redacoes");
        if (cancelled) return;
        if (!res.ok) {
          setErro(await lerErroApi(res, "Não foi possível carregar as propostas."));
          return;
        }
        const data: PropostaResumo[] = await res.json();
        if (!cancelled) setPropostas(data);
      } catch {
        if (!cancelled) setErro("Não foi possível conectar ao servidor.");
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  const niveis = [...new Set((propostas ?? []).map((p) => p.nivel))].sort();

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <CabecalhoModalidade voltar="/aluno/praticar" voltarRotulo="Praticar" eyebrow="Corrigida pela professora" titulo="Redação">
        <p className="mt-2 text-ink-soft">
          Escolha uma proposta, escreva seu texto em inglês e envie. A professora corrige o conteúdo, a organização e a
          linguagem, e deixa um comentário para você.
        </p>
      </CabecalhoModalidade>

      {erro ? (
        <Erro texto={erro} />
      ) : propostas === null ? (
        <Carregando texto="Carregando propostas…" />
      ) : propostas.length === 0 ? (
        <div className="card p-6 text-center text-ink-soft">Ainda não há propostas de redação. Volte em breve!</div>
      ) : (
        niveis.map((nivel) => (
          <section key={nivel} aria-labelledby={`nivel-${nivel}`} className="space-y-3">
            <h2 id={`nivel-${nivel}`} className="flex items-center gap-2 text-xl font-semibold text-ink">
              <span className="h-6 w-1.5 rounded-full bg-grape" aria-hidden />
              Nível {nivel}
            </h2>
            <ul className="space-y-3">
              {propostas
                .filter((p) => p.nivel === nivel)
                .map((p) => (
                  <li key={p.id}>
                    <Link
                      href={`/aluno/redacao/${p.id}`}
                      className="card flex items-center gap-4 p-5 transition-transform hover:-translate-y-0.5 focus:outline-none focus-visible:ring-4 focus-visible:ring-grape/30"
                    >
                      <div className="min-w-0 flex-1">
                        <div className="mb-1.5 flex flex-wrap items-center gap-1.5">
                          <Etiqueta tom="grape">
                            {p.minPalavras}–{p.maxPalavras} palavras
                          </Etiqueta>
                          <SeloSituacao situacao={p.situacao} nota={p.ultimaNota} />
                        </div>
                        <h3 className="font-display text-lg font-semibold text-ink">{p.titulo}</h3>
                        <p className="mt-1 line-clamp-2 text-sm text-ink-soft">{p.enunciado}</p>
                      </div>
                      <ChevronRight className="h-5 w-5 shrink-0 text-ink-faint" aria-hidden />
                    </Link>
                  </li>
                ))}
            </ul>
          </section>
        ))
      )}
    </div>
  );
}
