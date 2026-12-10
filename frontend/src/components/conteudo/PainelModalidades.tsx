"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { apiFetch } from "@/lib/api";
import { rotuloStatus, type StatusConteudo } from "@/lib/curso";
import { classeBotaoLink, classeBotaoPrimario, classeBotaoSecundario } from "@/components/conteudo/ui";
import {
  ordemTiposConjunto,
  rotuloHabilidadePratica,
  rotuloTipoConjunto,
  type ConjuntoResumo,
  type PropostaRedacaoResumo,
} from "@/components/conteudo/modalidades";

const corStatus: Record<StatusConteudo, string> = {
  rascunho: "bg-gray-100 text-ink-soft",
  revisao: "bg-sun-soft text-sun-ink",
  publicado: "bg-success-soft text-success-ink",
};

export type SecaoModalidade = "nivelamento" | "pratica" | "simulado" | "redacao";

const cabecalho: Record<SecaoModalidade, { titulo: string; texto: string }> = {
  nivelamento: {
    titulo: "Teste de nível",
    texto: "Confira o gabarito e publique quando estiver certo. O texto é editado nos arquivos de conteúdo (prisma/conteudo/modalidades).",
  },
  pratica: {
    titulo: "Prática livre",
    texto: "Confira o gabarito de cada conjunto e publique quando estiver certo. O texto é editado nos arquivos de conteúdo (prisma/conteudo/modalidades).",
  },
  simulado: {
    titulo: "Simulados",
    texto: "Confira o gabarito de cada simulado e publique quando estiver certo. O texto é editado nos arquivos de conteúdo (prisma/conteudo/modalidades).",
  },
  redacao: {
    titulo: "Propostas de redação",
    texto: "Os temas que o aluno pode escolher para escrever. Publique os que quiser oferecer.",
  },
};

const explicacaoTipo = {
  nivelamento: "Público, sem login: indica em que módulo o aluno deve começar. Não aprova módulo nem dá certificado.",
  pratica: "Atividades curtas fora da trilha, filtradas por habilidade, nível e tempo. Dão um pouco de XP.",
  simulado: "Prova com tempo, no formato de exame. Não mexe na trilha; o aluno vê a correção completa no fim.",
} as const;

/** Uma seção do submenu Conteúdo: teste de nível, prática livre, simulados ou propostas de redação. */
export function PainelModalidades({ secao }: { secao: SecaoModalidade }) {
  const router = useRouter();
  const [conjuntos, setConjuntos] = useState<ConjuntoResumo[] | null>(null);
  const [erro, setErro] = useState("");
  const [alterando, setAlterando] = useState<number | null>(null);
  const [propostas, setPropostas] = useState<PropostaRedacaoResumo[] | null>(null);
  const [erroPropostas, setErroPropostas] = useState("");
  const [alterandoProposta, setAlterandoProposta] = useState<number | null>(null);

  const carregar = useCallback(async () => {
    const res = await apiFetch("/conteudo/conjuntos").catch(() => null);
    if (!res) return setErro("Sem conexão com o servidor.");
    if (res.status === 401 || res.status === 403) return router.replace("/login");
    if (!res.ok) return setErro("Não foi possível carregar as modalidades.");
    setConjuntos((await res.json()) as ConjuntoResumo[]);
  }, [router]);

  const carregarPropostas = useCallback(async () => {
    const res = await apiFetch("/conteudo/redacoes").catch(() => null);
    if (!res) return setErroPropostas("Sem conexão com o servidor.");
    if (res.status === 401 || res.status === 403) return router.replace("/login");
    if (!res.ok) return setErroPropostas("Não foi possível carregar as propostas de redação.");
    setPropostas((await res.json()) as PropostaRedacaoResumo[]);
  }, [router]);

  useEffect(() => {
    queueMicrotask(() => {
      if (secao === "redacao") void carregarPropostas();
      else void carregar();
    });
  }, [secao, carregar, carregarPropostas]);

  async function alterarStatusProposta(p: PropostaRedacaoResumo, status: StatusConteudo) {
    setAlterandoProposta(p.id);
    setErroPropostas("");
    const res = await apiFetch(`/conteudo/redacoes/${p.id}/status`, {
      method: "PATCH",
      body: JSON.stringify({ status }),
    }).catch(() => null);
    setAlterandoProposta(null);
    if (!res?.ok) {
      const data = res ? await res.json().catch(() => ({})) : {};
      setErroPropostas(data.error ?? "Não foi possível alterar o status.");
      return;
    }
    void carregarPropostas();
  }

  async function alterarStatus(c: ConjuntoResumo, status: StatusConteudo) {
    setAlterando(c.id);
    setErro("");
    const res = await apiFetch(`/conteudo/conjuntos/${c.id}/status`, {
      method: "PATCH",
      body: JSON.stringify({ status }),
    }).catch(() => null);
    setAlterando(null);
    if (!res?.ok) {
      const data = res ? await res.json().catch(() => ({})) : {};
      setErro(data.error ?? "Não foi possível alterar o status.");
      return;
    }
    void carregar();
  }

  return (
    <div className="max-w-6xl mx-auto space-y-8">
      <div>
        <h1 className="text-2xl font-semibold tracking-[-0.02em] text-ink">{cabecalho[secao].titulo}</h1>
        <p className="text-ink-soft mt-1">{cabecalho[secao].texto}</p>
      </div>

      {secao !== "redacao" && erro && <p className="text-sm text-danger-ink bg-danger-soft px-4 py-3 rounded-2xl font-medium">{erro}</p>}

      {secao === "redacao" ? null : !conjuntos ? (
        !erro && <p className="p-8 rounded-xl bg-card border border-line text-ink-soft">Carregando…</p>
      ) : conjuntos.length === 0 ? (
        <p className="p-8 rounded-xl bg-card border border-line text-ink-soft">
          Nenhum conjunto importado ainda. Rode <code>npm run conteudo:importar</code> no backend.
        </p>
      ) : (
        ordemTiposConjunto.filter((tipo) => tipo === secao).map((tipo) => {
          const doTipo = conjuntos.filter((c) => c.tipo === tipo);
          if (!doTipo.length)
            return (
              <p key={tipo} className="p-8 rounded-xl bg-card border border-line text-ink-soft">
                Nenhum conjunto deste tipo importado ainda.
              </p>
            );
          return (
            <section key={tipo} className="space-y-3" aria-labelledby={`tipo-${tipo}`}>
              <div>
                <h2 id={`tipo-${tipo}`} className="sr-only">
                  {rotuloTipoConjunto[tipo]}
                </h2>
                <p className="text-sm text-ink-soft">{explicacaoTipo[tipo]}</p>
              </div>
              <ul className="space-y-2">
                {doTipo.map((c) => (
                  <li key={c.id} className="card flex flex-col gap-3 p-4 sm:flex-row sm:items-center">
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${corStatus[c.status]}`}>
                          {rotuloStatus[c.status]}
                        </span>
                        {c.nivel && <span className="text-xs font-semibold text-grape">{c.nivel}</span>}
                        {c.habilidade && (
                          <span className="text-xs text-ink-soft">{rotuloHabilidadePratica[c.habilidade] ?? c.habilidade}</span>
                        )}
                      </div>
                      <p className="mt-1 break-words font-semibold text-ink">{c.titulo}</p>
                      <p className="text-xs text-ink-soft">
                        {c.totalItens} itens · {c.tempoLimiteMin ? `${c.tempoLimiteMin} min de prova` : `~${c.minutos} min`} ·{" "}
                        {c.totalTentativas} {c.totalTentativas === 1 ? "tentativa" : "tentativas"} de alunos
                      </p>
                    </div>
                    <div className="flex flex-wrap gap-2">
                      <Link href={`/professor/conteudo/modalidades/${c.id}`} className={classeBotaoLink}>
                        Ver gabarito
                      </Link>
                      {c.status === "publicado" ? (
                        <button
                          type="button"
                          className={classeBotaoSecundario}
                          disabled={alterando === c.id}
                          onClick={() => alterarStatus(c, "revisao")}
                        >
                          {alterando === c.id ? "Salvando…" : "Despublicar"}
                        </button>
                      ) : (
                        <button
                          type="button"
                          className={classeBotaoPrimario}
                          disabled={alterando === c.id}
                          onClick={() => alterarStatus(c, "publicado")}
                        >
                          {alterando === c.id ? "Publicando…" : "Publicar"}
                        </button>
                      )}
                    </div>
                  </li>
                ))}
              </ul>
            </section>
          );
        })
      )}

      {secao === "redacao" && (
      <section className="space-y-3" aria-labelledby="tipo-redacao">
        <div>
          <h2 id="tipo-redacao" className="sr-only">
            Propostas de redação
          </h2>
          <p className="text-sm text-ink-soft">
            O aluno escreve um texto curto e a professora corrige pela rubrica em{" "}
            <Link href="/professor/redacoes" className="font-semibold text-accent hover:underline">
              Redações
            </Link>
            . Só as propostas publicadas aparecem para os alunos.
          </p>
        </div>
        {erroPropostas && (
          <p className="text-sm text-danger-ink bg-danger-soft px-4 py-3 rounded-2xl font-medium">{erroPropostas}</p>
        )}
        {!propostas ? (
          !erroPropostas && <p className="p-8 rounded-xl bg-card border border-line text-ink-soft">Carregando…</p>
        ) : propostas.length === 0 ? (
          <p className="p-8 rounded-xl bg-card border border-line text-ink-soft">
            Nenhuma proposta importada ainda. Rode <code>npm run conteudo:importar</code> no backend.
          </p>
        ) : (
          <ul className="space-y-2">
            {propostas.map((p) => (
              <li key={p.id} className="card flex flex-col gap-3 p-4 sm:flex-row sm:items-center">
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${corStatus[p.status]}`}>
                      {rotuloStatus[p.status]}
                    </span>
                    <span className="text-xs font-semibold text-grape">{p.nivel}</span>
                  </div>
                  <p className="mt-1 break-words font-semibold text-ink">{p.titulo}</p>
                  <p className="text-xs text-ink-soft">
                    {p.minPalavras}–{p.maxPalavras} palavras · {p.totalRedacoes}{" "}
                    {p.totalRedacoes === 1 ? "redação de aluno" : "redações de alunos"}
                  </p>
                </div>
                <div className="flex flex-wrap gap-2">
                  {p.status === "publicado" ? (
                    <button
                      type="button"
                      className={classeBotaoSecundario}
                      disabled={alterandoProposta === p.id}
                      onClick={() => alterarStatusProposta(p, "revisao")}
                    >
                      {alterandoProposta === p.id ? "Salvando…" : "Despublicar"}
                    </button>
                  ) : (
                    <button
                      type="button"
                      className={classeBotaoPrimario}
                      disabled={alterandoProposta === p.id}
                      onClick={() => alterarStatusProposta(p, "publicado")}
                    >
                      {alterandoProposta === p.id ? "Publicando…" : "Publicar"}
                    </button>
                  )}
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>
      )}
    </div>
  );
}
