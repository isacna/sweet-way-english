"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { ChevronRight, CircleCheck, PenLine } from "lucide-react";
import { Avatar, Cabecalho, Carregando, erroDaApi, Mensagem, Selo, Vazio } from "@/components/painel/ui";
import type { RedacaoFila, StatusRedacao } from "@/components/conteudo/modalidades";
import { apiFetch } from "@/lib/api";
import { tempoRelativoPt } from "@/lib/timePt";

const abas: { status: StatusRedacao; rotulo: string }[] = [
  { status: "enviada", rotulo: "Para corrigir" },
  { status: "corrigida", rotulo: "Corrigidas" },
];

export default function RedacoesProfessorPage() {
  const router = useRouter();
  const [aba, setAba] = useState<StatusRedacao>("enviada");
  const [listas, setListas] = useState<Partial<Record<StatusRedacao, RedacaoFila[]>>>({});
  const [erro, setErro] = useState("");

  const carregar = useCallback(
    async (status: StatusRedacao) => {
      setErro("");
      const res = await apiFetch(`/professor/redacoes?status=${status}`).catch(() => null);
      if (res?.status === 401 || res?.status === 403) return router.replace("/login?tipo=professor");
      if (!res?.ok) return setErro(await erroDaApi(res, "Não foi possível carregar as redações."));
      const lista = (await res.json()) as RedacaoFila[];
      setListas((atual) => ({ ...atual, [status]: lista }));
    },
    [router],
  );

  useEffect(() => {
    queueMicrotask(() => void carregar(aba));
  }, [carregar, aba]);

  const lista = listas[aba];
  const paraCorrigir = listas.enviada;

  function mudarAba(proxima: StatusRedacao, foco = false) {
    setAba(proxima);
    if (foco) document.getElementById(`aba-${proxima}`)?.focus();
  }

  return (
    <div className="mx-auto max-w-4xl space-y-6">
      <Cabecalho
        eyebrow="Curso"
        titulo="Redações"
        descricao="Textos que os alunos escreveram nas propostas de redação. Corrija pela rubrica: conteúdo, organização e linguagem."
      />

      <div
        role="tablist"
        aria-label="Situação das redações"
        className="inline-flex gap-1 rounded-2xl border border-line bg-card p-1"
        onKeyDown={(e) => {
          if (e.key !== "ArrowRight" && e.key !== "ArrowLeft") return;
          e.preventDefault();
          const i = abas.findIndex((a) => a.status === aba);
          const n = abas[(i + (e.key === "ArrowRight" ? 1 : abas.length - 1)) % abas.length];
          mudarAba(n.status, true);
        }}
      >
        {abas.map((a) => {
          const ativa = a.status === aba;
          return (
            <button
              key={a.status}
              id={`aba-${a.status}`}
              type="button"
              role="tab"
              aria-selected={ativa}
              aria-controls="painel-redacoes"
              tabIndex={ativa ? 0 : -1}
              onClick={() => mudarAba(a.status)}
              className={`inline-flex min-h-[44px] items-center gap-2 rounded-xl px-4 text-sm font-semibold transition-colors ${
                ativa ? "bg-accent text-white shadow-sm" : "text-ink-soft hover:bg-gray-100 hover:text-ink"
              }`}
            >
              {a.rotulo}
              {a.status === "enviada" && paraCorrigir && paraCorrigir.length > 0 && (
                <span
                  className={`rounded-full px-2 py-0.5 text-xs tabular-nums ${ativa ? "bg-white/20" : "bg-sun-soft text-sun-ink"}`}
                >
                  {paraCorrigir.length}
                </span>
              )}
            </button>
          );
        })}
      </div>

      <div id="painel-redacoes" role="tabpanel" aria-labelledby={`aba-${aba}`} className="space-y-3">
        {erro && <Mensagem tom="erro">{erro}</Mensagem>}

        {!lista ? (
          !erro && <Carregando />
        ) : lista.length === 0 ? (
          aba === "enviada" ? (
            <Vazio
              icone={<CircleCheck />}
              titulo="Nenhuma redação esperando correção"
              texto="Quando um aluno enviar uma redação, ela aparece aqui, das mais antigas para as mais novas."
            />
          ) : (
            <Vazio icone={<PenLine />} titulo="Nenhuma redação corrigida ainda" />
          )
        ) : (
          <>
            {aba === "enviada" && (
              <p className="text-sm text-ink-soft">
                {lista.length} {lista.length === 1 ? "redação espera" : "redações esperam"} correção. As mais antigas
                aparecem primeiro.
              </p>
            )}
            <ul className="card divide-y divide-line p-2 sm:p-3">
              {lista.map((r) => (
                <li key={r.id}>
                  <Link
                    href={`/professor/redacoes/${r.id}`}
                    className="group flex items-center gap-3 rounded-xl px-2 py-3 hover:bg-gray-50"
                  >
                    <Avatar nome={r.aluno.nome} />
                    <div className="min-w-0 flex-1">
                      <p className="truncate font-medium text-ink">{r.aluno.nome}</p>
                      <p className="flex min-w-0 items-center gap-2 text-sm text-ink-soft">
                        <span className="shrink-0 text-xs font-semibold text-accent">{r.proposta.nivel}</span>
                        <span className="truncate">{r.proposta.titulo}</span>
                      </p>
                      <p className="text-xs text-ink-faint">
                        {r.palavras} {r.palavras === 1 ? "palavra" : "palavras"} · enviada{" "}
                        {tempoRelativoPt(r.enviadaEm).toLowerCase()}
                        {r.status === "corrigida" && r.corrigidaEm && (
                          <>
                            {" "}
                            · corrigida {tempoRelativoPt(r.corrigidaEm).toLowerCase()}
                            {r.corretora ? ` por ${r.corretora}` : ""}
                          </>
                        )}
                      </p>
                    </div>
                    {r.status === "corrigida" ? (
                      <Selo tom="sucesso">Corrigida</Selo>
                    ) : (
                      <span className="hidden text-sm font-semibold text-accent sm:inline">Corrigir</span>
                    )}
                    <ChevronRight
                      aria-hidden
                      className="h-5 w-5 shrink-0 text-ink-faint transition-transform group-hover:translate-x-0.5"
                    />
                  </Link>
                </li>
              ))}
            </ul>
          </>
        )}
      </div>
    </div>
  );
}
