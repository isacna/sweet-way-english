"use client";

import { useState } from "react";
import { AcoesDialogo, Dialogo } from "@/components/painel/Dialogo";
import { classeBotao, classeCampo, classeRotulo, Mensagem } from "@/components/painel/ui";
import { apiFetch } from "@/lib/api";
import type { ProgressoTurma } from "./tipos";

type Modulo = ProgressoTurma["modulos"][number];

/** "a2-m03" → "A2 · Módulo 3". */
export function rotuloModulo(m: Pick<Modulo, "slug" | "ordem">) {
  const nivel = m.slug.split("-")[0]?.toUpperCase() ?? "";
  return `${nivel} · Módulo ${m.ordem}`;
}

/**
 * A professora escolhe onde o aluno começa a trilha (o mesmo efeito do teste de nível): os módulos anteriores ficam
 * liberados, sem contar como aprovados. PUT /professor/progresso/alunos/:id/ponto-partida.
 */
export function DialogoPontoPartida({
  aluno,
  modulos,
  onFechar,
  onSalvo,
}: {
  aluno: { id: number; nome: string; pontoPartidaModuloId: number | null };
  /** Módulos publicados, na ordem da trilha. */
  modulos: Modulo[];
  onFechar: () => void;
  onSalvo: (moduloId: number | null) => void;
}) {
  const [escolha, setEscolha] = useState<string>(aluno.pontoPartidaModuloId ? String(aluno.pontoPartidaModuloId) : "");
  const [salvando, setSalvando] = useState(false);
  const [erro, setErro] = useState("");

  // Agrupa por nível (A1, A2…) para o select ficar fácil de ler
  const porNivel = new Map<string, Modulo[]>();
  for (const m of modulos) {
    const nivel = m.slug.split("-")[0]?.toUpperCase() ?? "";
    porNivel.set(nivel, [...(porNivel.get(nivel) ?? []), m]);
  }

  async function salvar() {
    setSalvando(true);
    setErro("");
    const moduloId = escolha ? Number(escolha) : null;
    const res = await apiFetch(`/professor/progresso/alunos/${aluno.id}/ponto-partida`, {
      method: "PUT",
      body: JSON.stringify({ moduloId }),
    }).catch(() => null);
    setSalvando(false);
    if (!res?.ok) {
      const data = await res?.json().catch(() => ({}));
      setErro(typeof data?.error === "string" ? data.error : "Não foi possível salvar. Tente de novo.");
      return;
    }
    onSalvo(moduloId);
  }

  return (
    <Dialogo
      titulo={`Ponto de partida de ${aluno.nome}`}
      descricao="O aluno começa a trilha neste módulo. Os anteriores ficam abertos para revisar, mas não contam como aprovados: o certificado do nível continua pedindo os testes."
      onFechar={onFechar}
      largura="max-w-md"
      bloquearFechar={salvando}
    >
      <div className="space-y-4">
        <div>
          <label htmlFor="ponto-partida" className={classeRotulo}>
            Começa em
          </label>
          <select
            id="ponto-partida"
            value={escolha}
            onChange={(e) => setEscolha(e.target.value)}
            disabled={salvando}
            className={classeCampo}
          >
            <option value="">Do início (primeiro módulo)</option>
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
        </div>
        {erro && <Mensagem tom="erro">{erro}</Mensagem>}
        <AcoesDialogo>
          <button type="button" onClick={onFechar} disabled={salvando} className={classeBotao("secundario")}>
            Cancelar
          </button>
          <button
            type="button"
            onClick={() => void salvar()}
            disabled={salvando}
            aria-busy={salvando}
            className={classeBotao("primario")}
          >
            {salvando ? "Salvando…" : "Salvar"}
          </button>
        </AcoesDialogo>
      </div>
    </Dialogo>
  );
}
