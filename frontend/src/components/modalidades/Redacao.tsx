"use client";

import { ChevronRight, MessageSquareText } from "lucide-react";
import { BarraProgresso } from "@/components/curso/ui";
import { formatarDataHora } from "@/lib/curso";
import { REDACAO_NOTA_MAXIMA, type CorrecaoRedacao, type Redacao } from "@/lib/modalidades";
import { Etiqueta } from "./ui";

const criterios: { chave: "notaConteudo" | "notaOrganizacao" | "notaLinguagem"; rotulo: string; dica: string }[] = [
  { chave: "notaConteudo", rotulo: "Conteúdo", dica: "Respondeu à proposta e cobriu os pontos pedidos" },
  { chave: "notaOrganizacao", rotulo: "Organização", dica: "Ideias em ordem, frases ligadas, parágrafos" },
  { chave: "notaLinguagem", rotulo: "Linguagem", dica: "Gramática, vocabulário e ortografia" },
];

/** Rubrica da correção (três critérios de 0 a 5) + comentário da professora. */
export function CorrecaoView({ correcao }: { correcao: CorrecaoRedacao }) {
  const bom = correcao.percentual >= 70;
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <p className={`font-display text-4xl font-semibold ${bom ? "text-success-ink" : "text-sun-ink"}`}>
          {Math.round(correcao.percentual)}%
        </p>
        <p className="text-sm text-ink-soft">
          Corrigida{correcao.corretora ? ` por ${correcao.corretora}` : ""}
          {correcao.corrigidaEm ? ` em ${formatarDataHora(correcao.corrigidaEm)}` : ""}
        </p>
      </div>
      <div className="space-y-3">
        {criterios.map(({ chave, rotulo, dica }) => {
          const nota = correcao[chave];
          return (
            <div key={chave}>
              <div className="mb-1 flex justify-between gap-3 text-sm">
                <span>
                  <span className="font-semibold text-ink">{rotulo}</span>
                  <span className="hidden text-ink-faint sm:inline"> · {dica}</span>
                </span>
                <span className="font-semibold text-ink">
                  {nota}/{REDACAO_NOTA_MAXIMA}
                </span>
              </div>
              <BarraProgresso
                valor={(nota / REDACAO_NOTA_MAXIMA) * 100}
                rotulo={`${rotulo}: ${nota} de ${REDACAO_NOTA_MAXIMA}`}
                cor={nota >= 4 ? "bg-success-bright" : nota >= 3 ? "bg-sun" : "bg-danger-bright"}
              />
            </div>
          );
        })}
      </div>
      {correcao.comentario && (
        <div className="rounded-2xl bg-grape-mist p-4 ring-1 ring-grape/20">
          <p className="mb-1.5 flex items-center gap-2 text-sm font-semibold text-grape">
            <MessageSquareText className="h-4 w-4" aria-hidden />
            Comentário da professora
          </p>
          <p className="whitespace-pre-line text-ink">{correcao.comentario}</p>
        </div>
      )}
    </div>
  );
}

/** Texto enviado, só leitura. */
export function TextoEnviado({ texto }: { texto: string }) {
  return (
    <div lang="en" className="whitespace-pre-wrap break-words rounded-2xl bg-gray-50 p-4 leading-relaxed text-ink ring-1 ring-line">
      {texto}
    </div>
  );
}

function rotuloStatus(r: Redacao) {
  if (r.status === "corrigida") return <Etiqueta tom="sucesso">Corrigida{r.correcao ? ` · ${Math.round(r.correcao.percentual)}%` : ""}</Etiqueta>;
  if (r.status === "enviada") return <Etiqueta tom="sol">Aguardando correção</Etiqueta>;
  return <Etiqueta>Rascunho</Etiqueta>;
}

/** Redações anteriores para a mesma proposta, recolhidas. */
export function RedacoesAnteriores({ redacoes }: { redacoes: Redacao[] }) {
  if (redacoes.length === 0) return null;
  return (
    <section aria-labelledby="redacoes-anteriores" className="space-y-3">
      <h2 id="redacoes-anteriores" className="text-lg font-semibold text-ink">
        Versões anteriores
      </h2>
      <ul className="space-y-2">
        {redacoes.map((r) => (
          <li key={r.id}>
            <details className="group card">
              <summary className="flex min-h-[52px] cursor-pointer flex-wrap items-center gap-2 px-4 py-3 text-sm">
                <ChevronRight className="h-4 w-4 text-ink-faint transition-transform group-open:rotate-90" aria-hidden />
                <span className="font-semibold text-ink">
                  {formatarDataHora(r.enviadaEm ?? r.atualizadoEm)}
                </span>
                <span className="text-ink-faint">· {r.palavras} palavras</span>
                {rotuloStatus(r)}
              </summary>
              <div className="space-y-4 border-t border-line p-4">
                <TextoEnviado texto={r.texto} />
                {r.correcao && <CorrecaoView correcao={r.correcao} />}
              </div>
            </details>
          </li>
        ))}
      </ul>
    </section>
  );
}
