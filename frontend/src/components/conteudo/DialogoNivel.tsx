"use client";

import { useState } from "react";
import { AcoesDialogo, Dialogo } from "@/components/painel/Dialogo";
import { classeBotao, classeCampo, classeRotulo, erroDaApi, Mensagem } from "@/components/painel/ui";
import { apiFetch } from "@/lib/api";

export type NivelEditavel = { id: number; codigo: string; nome: string; descricao?: string | null };

/**
 * Criar um nível novo da trilha (ex.: A3 · Intermediário) ou renomear um existente
 * (POST/PUT /api/conteudo/niveis). O nível novo entra no fim da trilha e só aparece para os alunos
 * quando tiver módulo publicado. O código não muda depois: está nos módulos e nas regras de turma.
 */
export function DialogoNivel({
  nivel,
  onFechar,
  onSalvo,
}: {
  /** Sem nível = criar. */
  nivel?: NivelEditavel;
  onFechar: () => void;
  onSalvo: (n: NivelEditavel) => void;
}) {
  const [codigo, setCodigo] = useState(nivel?.codigo ?? "");
  const [nome, setNome] = useState(nivel?.nome ?? "");
  const [descricao, setDescricao] = useState(nivel?.descricao ?? "");
  const [salvando, setSalvando] = useState(false);
  const [erro, setErro] = useState("");

  async function salvar(e: React.FormEvent) {
    e.preventDefault();
    setSalvando(true);
    setErro("");
    const res = await apiFetch(nivel ? `/conteudo/niveis/${nivel.id}` : "/conteudo/niveis", {
      method: nivel ? "PUT" : "POST",
      body: JSON.stringify(nivel ? { nome, descricao } : { codigo, nome, descricao }),
    }).catch(() => null);
    setSalvando(false);
    if (!res?.ok) return setErro(await erroDaApi(res, "Não foi possível salvar o nível."));
    onSalvo((await res.json()) as NivelEditavel);
  }

  return (
    <Dialogo
      titulo={nivel ? `Editar nível ${nivel.codigo}` : "Novo nível"}
      descricao={
        nivel
          ? "O código não muda; dá para trocar o nome e a descrição."
          : "Entra no fim da trilha, depois dos níveis que já existem. Os alunos só veem quando houver módulo publicado nele."
      }
      onFechar={onFechar}
      largura="max-w-md"
      bloquearFechar={salvando}
    >
      <form onSubmit={(e) => void salvar(e)} className="space-y-4">
        {!nivel && (
          <div>
            <label htmlFor="nivel-codigo" className={classeRotulo}>
              Código
            </label>
            <input
              id="nivel-codigo"
              value={codigo}
              onChange={(e) => setCodigo(e.target.value.toUpperCase().replace(/\s/g, ""))}
              maxLength={6}
              placeholder="A3"
              required
              autoFocus
              className={classeCampo}
            />
            <p className="mt-1.5 text-xs text-ink-soft">Curto, sem espaço: vira o começo do nome dos módulos (a3-m01…).</p>
          </div>
        )}
        <div>
          <label htmlFor="nivel-nome" className={classeRotulo}>
            Nome
          </label>
          <input
            id="nivel-nome"
            value={nome}
            onChange={(e) => setNome(e.target.value)}
            maxLength={80}
            placeholder="Intermediário"
            required
            autoFocus={!!nivel}
            className={classeCampo}
          />
        </div>
        <div>
          <label htmlFor="nivel-descricao" className={classeRotulo}>
            Descrição <span className="font-normal text-ink-faint">(opcional)</span>
          </label>
          <textarea
            id="nivel-descricao"
            value={descricao}
            onChange={(e) => setDescricao(e.target.value)}
            maxLength={500}
            rows={3}
            className={classeCampo}
          />
        </div>
        {erro && <Mensagem tom="erro">{erro}</Mensagem>}
        <AcoesDialogo>
          <button type="button" onClick={onFechar} disabled={salvando} className={classeBotao("secundario")}>
            Cancelar
          </button>
          <button type="submit" disabled={salvando} aria-busy={salvando} className={classeBotao("primario")}>
            {salvando ? "Salvando…" : nivel ? "Salvar" : "Criar nível"}
          </button>
        </AcoesDialogo>
      </form>
    </Dialogo>
  );
}
