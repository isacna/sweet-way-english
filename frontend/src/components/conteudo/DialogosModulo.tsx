"use client";

// Diálogos da lista de conteúdo da professora: criar/editar os dados de um módulo e criar uma lição nova.

import { useEffect, useId, useState, type FormEvent } from "react";
import { apiFetch } from "@/lib/api";
import { AcoesDialogo, Dialogo } from "@/components/painel/Dialogo";
import { Campo, Carregando, Mensagem, classeBotao, classeCampo, erroDaApi } from "@/components/painel/ui";
import type { DadosModulo, ModuloEdicao } from "./tipos";

type FormModulo = Record<keyof DadosModulo, string>;

const FORM_VAZIO: FormModulo = {
  titulo: "",
  tema: "",
  descricao: "",
  canDos: "",
  gramatica: "",
  vocabulario: "",
  funcao: "",
  pronuncia: "",
};

const MAX_CAN_DOS = 10;

function paraForm(m: ModuloEdicao): FormModulo {
  return {
    titulo: m.titulo,
    tema: m.tema,
    descricao: m.descricao,
    canDos: m.canDos.join("\n"),
    gramatica: m.gramatica,
    vocabulario: m.vocabulario,
    funcao: m.funcao,
    pronuncia: m.pronuncia ?? "",
  };
}

function linhas(texto: string): string[] {
  return texto
    .split("\n")
    .map((l) => l.trim())
    .filter(Boolean);
}

/**
 * Cria (com `nivel`) ou edita (com `moduloId`) os dados de um módulo. Na edição, carrega o módulo
 * por `GET /conteudo/modulos/:id` antes de mostrar o formulário. `onSalvo` recebe o módulo salvo.
 */
export function DialogoModulo({
  nivel,
  moduloId,
  onFechar,
  onSalvo,
}: {
  nivel?: { id: number; codigo: string; nome: string };
  moduloId?: number;
  onFechar: () => void;
  onSalvo: (m: ModuloEdicao) => void;
}) {
  const editando = moduloId != null;
  const base = useId();
  const [form, setForm] = useState<FormModulo | null>(editando ? null : FORM_VAZIO);
  const [erroCarga, setErroCarga] = useState("");
  const [erro, setErro] = useState("");
  const [salvando, setSalvando] = useState(false);

  useEffect(() => {
    if (moduloId == null) return;
    let cancelado = false;
    (async () => {
      const res = await apiFetch(`/conteudo/modulos/${moduloId}`).catch(() => null);
      if (cancelado) return;
      if (!res || !res.ok) {
        setErroCarga(await erroDaApi(res, "Não foi possível carregar os dados do módulo."));
        return;
      }
      const m = (await res.json()) as ModuloEdicao;
      if (!cancelado) setForm(paraForm(m));
    })();
    return () => {
      cancelado = true;
    };
  }, [moduloId]);

  function mudar(campo: keyof FormModulo, valor: string) {
    setForm((f) => (f ? { ...f, [campo]: valor } : f));
  }

  async function salvar(e: FormEvent) {
    e.preventDefault();
    if (!form) return;
    const canDos = linhas(form.canDos);
    if (canDos.length === 0) {
      setErro("Escreva pelo menos um objetivo (can-do), um por linha.");
      return;
    }
    if (canDos.length > MAX_CAN_DOS) {
      setErro(`No máximo ${MAX_CAN_DOS} objetivos (há ${canDos.length} linhas preenchidas).`);
      return;
    }
    const dados = {
      titulo: form.titulo.trim(),
      tema: form.tema.trim(),
      descricao: form.descricao.trim(),
      canDos,
      gramatica: form.gramatica.trim(),
      vocabulario: form.vocabulario.trim(),
      funcao: form.funcao.trim(),
      pronuncia: form.pronuncia.trim() || null,
    };
    setErro("");
    setSalvando(true);
    const res = await apiFetch(editando ? `/conteudo/modulos/${moduloId}` : "/conteudo/modulos", {
      method: editando ? "PUT" : "POST",
      body: JSON.stringify(editando ? dados : { ...dados, nivelId: nivel?.id }),
    }).catch(() => null);
    if (!res || !res.ok) {
      setErro(await erroDaApi(res, "Não foi possível salvar o módulo."));
      setSalvando(false);
      return;
    }
    const salvo = (await res.json()) as ModuloEdicao;
    setSalvando(false);
    onSalvo(salvo);
  }

  const id = (c: string) => `${base}-${c}`;
  const nCanDos = form ? linhas(form.canDos).length : 0;

  return (
    <Dialogo
      titulo={editando ? "Editar dados do módulo" : "Novo módulo"}
      descricao={
        editando
          ? "Estes dados aparecem para o aluno na trilha e no início do módulo."
          : `O módulo entra no fim do nível ${nivel?.codigo ?? ""} como rascunho: nenhum aluno vê até você publicar.`
      }
      onFechar={onFechar}
      largura="max-w-2xl"
      bloquearFechar={salvando}
    >
      {erroCarga ? (
        <>
          <Mensagem tom="erro">{erroCarga}</Mensagem>
          <AcoesDialogo>
            <button type="button" onClick={onFechar} className={classeBotao("secundario")}>
              Fechar
            </button>
          </AcoesDialogo>
        </>
      ) : !form ? (
        <Carregando texto="Carregando dados do módulo…" />
      ) : (
        <form onSubmit={(e) => void salvar(e)} className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <Campo id={id("titulo")} rotulo="Título" obrigatorio>
              <input
                id={id("titulo")}
                className={classeCampo}
                value={form.titulo}
                onChange={(e) => mudar("titulo", e.target.value)}
                maxLength={120}
                required
              />
            </Campo>
            <Campo id={id("tema")} rotulo="Tema" obrigatorio dica="Ex.: Apresentações e cumprimentos">
              <input
                id={id("tema")}
                className={classeCampo}
                value={form.tema}
                onChange={(e) => mudar("tema", e.target.value)}
                maxLength={200}
                required
                aria-describedby={`${id("tema")}-dica`}
              />
            </Campo>
          </div>
          <Campo id={id("descricao")} rotulo="Descrição" obrigatorio>
            <textarea
              id={id("descricao")}
              className={classeCampo}
              rows={3}
              value={form.descricao}
              onChange={(e) => mudar("descricao", e.target.value)}
              maxLength={1000}
              required
            />
          </Campo>
          <Campo
            id={id("candos")}
            rotulo="Objetivos (can-dos)"
            obrigatorio
            dica={`Um por linha, de 1 a ${MAX_CAN_DOS}. Ex.: "Consigo me apresentar e dizer de onde sou." (${nCanDos}/${MAX_CAN_DOS})`}
          >
            <textarea
              id={id("candos")}
              className={classeCampo}
              rows={4}
              value={form.canDos}
              onChange={(e) => mudar("canDos", e.target.value)}
              required
              aria-describedby={`${id("candos")}-dica`}
              aria-invalid={nCanDos > MAX_CAN_DOS || undefined}
            />
          </Campo>
          <Campo id={id("gramatica")} rotulo="Gramática" obrigatorio>
            <textarea
              id={id("gramatica")}
              className={classeCampo}
              rows={2}
              value={form.gramatica}
              onChange={(e) => mudar("gramatica", e.target.value)}
              maxLength={1000}
              required
            />
          </Campo>
          <Campo id={id("vocabulario")} rotulo="Vocabulário" obrigatorio>
            <textarea
              id={id("vocabulario")}
              className={classeCampo}
              rows={2}
              value={form.vocabulario}
              onChange={(e) => mudar("vocabulario", e.target.value)}
              maxLength={1000}
              required
            />
          </Campo>
          <div className="grid gap-4 sm:grid-cols-2">
            <Campo id={id("funcao")} rotulo="Função comunicativa" obrigatorio>
              <input
                id={id("funcao")}
                className={classeCampo}
                value={form.funcao}
                onChange={(e) => mudar("funcao", e.target.value)}
                maxLength={500}
                required
              />
            </Campo>
            <Campo id={id("pronuncia")} rotulo="Pronúncia" opcional>
              <input
                id={id("pronuncia")}
                className={classeCampo}
                value={form.pronuncia}
                onChange={(e) => mudar("pronuncia", e.target.value)}
                maxLength={500}
              />
            </Campo>
          </div>
          <div aria-live="assertive">{erro && <Mensagem tom="erro">{erro}</Mensagem>}</div>
          <AcoesDialogo>
            <button type="button" onClick={onFechar} disabled={salvando} className={classeBotao("secundario")}>
              Cancelar
            </button>
            <button type="submit" disabled={salvando} aria-busy={salvando} className={classeBotao("primario")}>
              {salvando ? "Salvando…" : editando ? "Salvar alterações" : "Criar módulo"}
            </button>
          </AcoesDialogo>
        </form>
      )}
    </Dialogo>
  );
}

/** Cria uma lição em rascunho no fim do módulo; `onCriada` recebe o id (a página abre o editor). */
export function DialogoNovaLicao({
  modulo,
  onFechar,
  onCriada,
}: {
  modulo: { id: number; titulo: string };
  onFechar: () => void;
  onCriada: (id: number) => void;
}) {
  const base = useId();
  const [titulo, setTitulo] = useState("");
  const [objetivo, setObjetivo] = useState("");
  const [minutos, setMinutos] = useState("15");
  const [erro, setErro] = useState("");
  const [salvando, setSalvando] = useState(false);

  async function criar(e: FormEvent) {
    e.preventDefault();
    const min = Number(minutos);
    if (!Number.isInteger(min) || min < 5 || min > 90) {
      setErro("Os minutos estimados devem ser um número inteiro entre 5 e 90.");
      return;
    }
    setErro("");
    setSalvando(true);
    const res = await apiFetch(`/conteudo/modulos/${modulo.id}/licoes`, {
      method: "POST",
      body: JSON.stringify({ titulo: titulo.trim(), objetivo: objetivo.trim(), minutosEstimados: min }),
    }).catch(() => null);
    if (!res || !res.ok) {
      setErro(await erroDaApi(res, "Não foi possível criar a lição."));
      setSalvando(false);
      return;
    }
    const { id } = (await res.json()) as { id: number };
    onCriada(id);
  }

  return (
    <Dialogo
      titulo="Nova lição"
      descricao={
        <>
          Entra no fim de <strong>{modulo.titulo}</strong> como rascunho. Em seguida o editor abre para você escrever a
          explicação e os exercícios.
        </>
      }
      onFechar={onFechar}
      bloquearFechar={salvando}
    >
      <form onSubmit={(e) => void criar(e)} className="space-y-4">
        <Campo id={`${base}-titulo`} rotulo="Título" obrigatorio>
          <input
            id={`${base}-titulo`}
            className={classeCampo}
            value={titulo}
            onChange={(e) => setTitulo(e.target.value)}
            maxLength={120}
            required
          />
        </Campo>
        <Campo id={`${base}-objetivo`} rotulo="Objetivo" obrigatorio dica="O que o aluno consegue fazer ao final.">
          <textarea
            id={`${base}-objetivo`}
            className={classeCampo}
            rows={2}
            value={objetivo}
            onChange={(e) => setObjetivo(e.target.value)}
            maxLength={300}
            required
            aria-describedby={`${base}-objetivo-dica`}
          />
        </Campo>
        <Campo id={`${base}-minutos`} rotulo="Minutos estimados" obrigatorio dica="Entre 5 e 90.">
          <input
            id={`${base}-minutos`}
            type="number"
            inputMode="numeric"
            min={5}
            max={90}
            step={1}
            className={`${classeCampo} sm:max-w-[10rem]`}
            value={minutos}
            onChange={(e) => setMinutos(e.target.value)}
            required
            aria-describedby={`${base}-minutos-dica`}
          />
        </Campo>
        <div aria-live="assertive">{erro && <Mensagem tom="erro">{erro}</Mensagem>}</div>
        <AcoesDialogo>
          <button type="button" onClick={onFechar} disabled={salvando} className={classeBotao("secundario")}>
            Cancelar
          </button>
          <button type="submit" disabled={salvando} aria-busy={salvando} className={classeBotao("primario")}>
            {salvando ? "Criando…" : "Criar e abrir o editor"}
          </button>
        </AcoesDialogo>
      </form>
    </Dialogo>
  );
}
