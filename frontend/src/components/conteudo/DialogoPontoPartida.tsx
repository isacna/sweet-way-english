"use client";

import { useEffect, useMemo, useState } from "react";
import { AcoesDialogo, Dialogo } from "@/components/painel/Dialogo";
import { CaixaMarcar, classeBotao, classeCampo, classeRotulo, Mensagem } from "@/components/painel/ui";
import { buscarNiveisPublicados, type NivelPublicado } from "@/components/turmas/NiveisDaTurma";
import { apiFetch } from "@/lib/api";
import type { ProgressoTurma } from "./tipos";

type Modulo = ProgressoTurma["modulos"][number];
type Aluno = ProgressoTurma["alunos"][number];

/** "a2-m03" → "A2". */
export const nivelDoModulo = (m: Pick<Modulo, "slug">) => m.slug.split("-")[0]?.toUpperCase() ?? "";

/** "a2-m03" → "A2 · Módulo 3". */
export function rotuloModulo(m: Pick<Modulo, "slug" | "ordem">) {
  return `${nivelDoModulo(m)} · Módulo ${m.ordem}`;
}

/** Texto curto da trilha do aluno para a tabela de Progresso. */
export function resumoTrilha(aluno: Aluno, modulos: Modulo[]) {
  const niveis = aluno.niveisVisiveis ? aluno.niveisVisiveis.join(", ") : "todos os níveis";
  const origem = aluno.origemNiveis === "aluno" ? " (só dele)" : aluno.origemNiveis === "turma" ? " (da turma)" : "";
  const inicio = modulos.find((m) => m.id === aluno.pontoPartidaModuloId);
  return `Vê ${niveis}${origem}${inicio ? ` · começa em ${rotuloModulo(inicio)}` : ""}`;
}

/**
 * Trilha de um aluno, definida pela professora:
 *  - níveis que ele vê: igual à turma (padrão) ou uma lista só dele, que sobrepõe a turma
 *    (PUT /professor/progresso/alunos/:id/niveis);
 *  - ponto de partida, como o teste de nível: os módulos anteriores ficam liberados, sem contar como aprovados
 *    (PUT /professor/progresso/alunos/:id/ponto-partida).
 */
export function DialogoPontoPartida({
  aluno,
  modulos,
  onFechar,
  onSalvo,
}: {
  aluno: Aluno;
  /** Módulos publicados, na ordem da trilha. */
  modulos: Modulo[];
  onFechar: () => void;
  onSalvo: () => void;
}) {
  const [disponiveis, setDisponiveis] = useState<NivelPublicado[]>([]);
  const [proprio, setProprio] = useState(aluno.niveisLiberados !== null);
  const [marcados, setMarcados] = useState<string[]>(aluno.niveisLiberados ?? aluno.niveisVisiveis ?? []);
  const [escolha, setEscolha] = useState<string>(aluno.pontoPartidaModuloId ? String(aluno.pontoPartidaModuloId) : "");
  const [salvando, setSalvando] = useState(false);
  const [erro, setErro] = useState("");

  useEffect(() => {
    let cancelado = false;
    buscarNiveisPublicados().then((n) => {
      if (!cancelado) setDisponiveis(n);
    });
    return () => {
      cancelado = true;
    };
  }, []);

  // Níveis que o aluno verá com a escolha atual (para limitar o ponto de partida). Voltando a "igual à turma" a partir
  // de uma regra própria, a tela não sabe o resultado da turma: mostra todos os módulos.
  const visiveis = proprio ? marcados : aluno.niveisLiberados === null ? aluno.niveisVisiveis : null;
  const modulosVisiveis = useMemo(
    () => (visiveis ? modulos.filter((m) => visiveis.includes(nivelDoModulo(m))) : modulos),
    [modulos, visiveis],
  );
  const inicioEscondido = escolha !== "" && !modulosVisiveis.some((m) => String(m.id) === escolha);

  const porNivel = new Map<string, Modulo[]>();
  for (const m of modulosVisiveis) porNivel.set(nivelDoModulo(m), [...(porNivel.get(nivelDoModulo(m)) ?? []), m]);

  async function salvar() {
    if (proprio && marcados.length === 0) return setErro("Marque ao menos um nível, ou escolha “Igual à turma”.");
    setSalvando(true);
    setErro("");
    const niveis = proprio ? marcados : null;
    const niveisMudou = JSON.stringify(niveis && [...niveis].sort()) !== JSON.stringify(aluno.niveisLiberados && [...aluno.niveisLiberados].sort());
    const moduloId = escolha && !inicioEscondido ? Number(escolha) : null;
    const inicioMudou = moduloId !== aluno.pontoPartidaModuloId;
    const pedidos: Promise<Response | null>[] = [];
    if (niveisMudou) {
      pedidos.push(
        apiFetch(`/professor/progresso/alunos/${aluno.id}/niveis`, { method: "PUT", body: JSON.stringify({ niveis }) }).catch(() => null),
      );
    }
    if (inicioMudou) {
      pedidos.push(
        apiFetch(`/professor/progresso/alunos/${aluno.id}/ponto-partida`, {
          method: "PUT",
          body: JSON.stringify({ moduloId }),
        }).catch(() => null),
      );
    }
    const respostas = await Promise.all(pedidos);
    setSalvando(false);
    const falha = respostas.find((r) => !r?.ok);
    if (falha !== undefined) {
      const data = await falha?.json().catch(() => ({}));
      setErro(typeof data?.error === "string" ? data.error : "Não foi possível salvar. Tente de novo.");
      return;
    }
    onSalvo();
  }

  const opcao = "flex min-h-[44px] cursor-pointer items-center gap-3 rounded-xl border border-line bg-gray-50 px-3.5 py-2.5 text-sm text-ink";

  return (
    <Dialogo
      titulo={`Trilha de ${aluno.nome}`}
      descricao="O que este aluno vê no curso e onde ele começa. Esconder um nível não apaga o progresso nem os certificados."
      onFechar={onFechar}
      largura="max-w-md"
      bloquearFechar={salvando}
    >
      <div className="space-y-5">
        <fieldset className="space-y-2" disabled={salvando}>
          <legend className={classeRotulo}>Níveis que ele vê</legend>
          <label className={opcao}>
            <input type="radio" name="niveis-aluno" checked={!proprio} onChange={() => setProprio(false)} className="h-5 w-5 accent-accent" />
            <span>
              <span className="font-medium">Igual à turma</span>
              <span className="block text-ink-soft">
                {aluno.turmas.length ? "Segue o que a turma libera." : "Sem turma: vê todos os níveis publicados."}
              </span>
            </span>
          </label>
          <label className={opcao}>
            <input type="radio" name="niveis-aluno" checked={proprio} onChange={() => setProprio(true)} className="h-5 w-5 accent-accent" />
            <span className="font-medium">Só para este aluno</span>
          </label>
          {proprio && (
            <div className="grid gap-2 pl-2 sm:grid-cols-2">
              {disponiveis.map((n) => (
                <CaixaMarcar
                  key={n.codigo}
                  id={`aluno-${aluno.id}-nivel-${n.codigo}`}
                  checked={marcados.includes(n.codigo)}
                  onChange={(v) => setMarcados((m) => (v ? [...m, n.codigo] : m.filter((c) => c !== n.codigo)))}
                >
                  <span className="font-medium">{n.codigo}</span> <span className="text-ink-soft">{n.nome}</span>
                </CaixaMarcar>
              ))}
            </div>
          )}
        </fieldset>

        <div>
          <label htmlFor="ponto-partida" className={classeRotulo}>
            Começa em
          </label>
          <select
            id="ponto-partida"
            value={inicioEscondido ? "" : escolha}
            onChange={(e) => setEscolha(e.target.value)}
            disabled={salvando}
            className={classeCampo}
          >
            <option value="">Do início (primeiro módulo que ele vê)</option>
            {[...porNivel.entries()].map(([nivel, lista]) => (
              <optgroup key={nivel} label={`Nível ${nivel}`}>
                {lista.map((m) => (
                  <option key={m.id} value={m.id}>
                    {rotuloModulo(m)}: {m.titulo}
                  </option>
                ))}
              </optgroup>
            ))}
          </select>
          <p className="mt-1.5 text-xs text-ink-soft">
            Os módulos anteriores ficam abertos para revisar, mas não contam como aprovados: o certificado continua pedindo
            os testes.
          </p>
          {inicioEscondido && (
            <p className="mt-1.5 text-xs font-medium text-danger-ink">
              O ponto de partida atual está num nível que ele não vai ver: ao salvar, ele volta para o início.
            </p>
          )}
        </div>

        {erro && <Mensagem tom="erro">{erro}</Mensagem>}
        <AcoesDialogo>
          <button type="button" onClick={onFechar} disabled={salvando} className={classeBotao("secundario")}>
            Cancelar
          </button>
          <button type="button" onClick={() => void salvar()} disabled={salvando} aria-busy={salvando} className={classeBotao("primario")}>
            {salvando ? "Salvando…" : "Salvar"}
          </button>
        </AcoesDialogo>
      </div>
    </Dialogo>
  );
}
