"use client";

import { useEffect, useState } from "react";
import { Layers } from "lucide-react";
import { CaixaMarcar, classeBotao, erroDaApi, Mensagem } from "@/components/painel/ui";
import { apiFetch } from "@/lib/api";

export type NivelPublicado = { codigo: string; nome: string };

/** Níveis com módulo publicado (GET /professor/progresso/niveis). */
export async function buscarNiveisPublicados(): Promise<NivelPublicado[]> {
  const res = await apiFetch("/professor/progresso/niveis").catch(() => null);
  return res?.ok ? ((await res.json()) as NivelPublicado[]) : [];
}

/** O JSON guardado na turma/aluno: lista de códigos ou null (sem regra). */
export function lerNiveis(valor: unknown): string[] | null {
  return Array.isArray(valor) && valor.length ? valor.filter((v): v is string => typeof v === "string") : null;
}

const mesmaLista = (a: string[] | null, b: string[] | null) =>
  JSON.stringify(a === null ? null : [...a].sort()) === JSON.stringify(b === null ? null : [...b].sort());

/**
 * Níveis do curso que os alunos desta turma veem na trilha. "Todos" é o padrão; marcando só alguns, os outros somem
 * da trilha desses alunos (sem apagar progresso). Um aluno pode ter regra própria em Progresso, que sobrepõe a turma.
 */
export function NiveisDaTurma({ turmaId, niveisLiberados }: { turmaId: number; niveisLiberados: unknown }) {
  const inicial = lerNiveis(niveisLiberados);
  const [disponiveis, setDisponiveis] = useState<NivelPublicado[] | null>(null);
  const [salvo, setSalvo] = useState<string[] | null>(inicial);
  const [todos, setTodos] = useState(inicial === null);
  const [marcados, setMarcados] = useState<string[]>(inicial ?? []);
  const [salvando, setSalvando] = useState(false);
  const [aviso, setAviso] = useState<{ tom: "sucesso" | "erro"; texto: string } | null>(null);

  useEffect(() => {
    let cancelado = false;
    buscarNiveisPublicados().then((n) => {
      if (!cancelado) setDisponiveis(n);
    });
    return () => {
      cancelado = true;
    };
  }, []);

  const escolha = todos ? null : marcados;
  const mudou = !mesmaLista(escolha, salvo);

  async function salvar() {
    if (!todos && marcados.length === 0) {
      setAviso({ tom: "erro", texto: "Marque ao menos um nível, ou escolha “Todos os níveis publicados”." });
      return;
    }
    setSalvando(true);
    setAviso(null);
    const res = await apiFetch(`/turmas/${turmaId}/niveis`, {
      method: "PUT",
      body: JSON.stringify({ niveis: escolha }),
    }).catch(() => null);
    setSalvando(false);
    if (!res?.ok) {
      setAviso({ tom: "erro", texto: await erroDaApi(res, "Não foi possível salvar.") });
      return;
    }
    const { niveisLiberados: novo } = (await res.json()) as { niveisLiberados: string[] | null };
    setSalvo(novo);
    setAviso({
      tom: "sucesso",
      texto: novo
        ? `Os alunos desta turma agora veem: ${novo.join(", ")}.`
        : "Os alunos desta turma veem todos os níveis publicados.",
    });
  }

  const opcao = "flex min-h-[44px] cursor-pointer items-center gap-3 rounded-xl border border-line bg-gray-50 px-3.5 py-2.5 text-sm text-ink";

  return (
    <section aria-labelledby="niveis-turma-titulo" className="card p-4 sm:p-5">
      <div className="flex items-start gap-3">
        <span aria-hidden className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-grape-soft text-grape">
          <Layers className="h-5 w-5" />
        </span>
        <div className="min-w-0 flex-1">
          <h2 id="niveis-turma-titulo" className="text-base font-semibold text-ink">
            Níveis do curso nesta turma
          </h2>
          <p className="mt-0.5 text-sm text-ink-soft">
            Quais níveis os alunos desta turma veem na trilha. Um aluno pode ter uma regra própria em Progresso.
          </p>
        </div>
      </div>

      <fieldset className="mt-4 space-y-2" disabled={salvando || disponiveis === null}>
        <legend className="sr-only">Níveis que os alunos desta turma veem</legend>
        <label className={opcao}>
          <input
            type="radio"
            name={`niveis-${turmaId}`}
            checked={todos}
            onChange={() => setTodos(true)}
            className="h-5 w-5 accent-accent"
          />
          <span>
            <span className="font-medium">Todos os níveis publicados</span>
            <span className="block text-ink-soft">Inclui os níveis que forem publicados depois.</span>
          </span>
        </label>
        <label className={opcao}>
          <input
            type="radio"
            name={`niveis-${turmaId}`}
            checked={!todos}
            onChange={() => setTodos(false)}
            className="h-5 w-5 accent-accent"
          />
          <span className="font-medium">Só os níveis marcados</span>
        </label>
        {!todos && (
          <div className="grid gap-2 pl-2 sm:grid-cols-2">
            {(disponiveis ?? []).map((n) => (
              <CaixaMarcar
                key={n.codigo}
                id={`turma-${turmaId}-nivel-${n.codigo}`}
                checked={marcados.includes(n.codigo)}
                onChange={(v) => setMarcados((m) => (v ? [...m, n.codigo] : m.filter((c) => c !== n.codigo)))}
              >
                <span className="font-medium">{n.codigo}</span> <span className="text-ink-soft">{n.nome}</span>
              </CaixaMarcar>
            ))}
          </div>
        )}
      </fieldset>

      <div className="mt-4 flex flex-wrap items-center gap-3">
        <button
          type="button"
          onClick={() => void salvar()}
          disabled={salvando || !mudou}
          className={classeBotao("primario")}
        >
          {salvando ? "Salvando…" : "Salvar níveis"}
        </button>
        <span className="text-sm text-ink-soft">Hoje: {salvo ? salvo.join(", ") : "todos os níveis"}</span>
      </div>
      {aviso && (
        <Mensagem tom={aviso.tom} className="mt-3">
          {aviso.texto}
        </Mensagem>
      )}
    </section>
  );
}
