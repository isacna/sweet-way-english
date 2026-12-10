// Modelo de formulário do editor do teste de módulo (só professora).
// Cada item é um `ExercicioForm` (o mesmo do editor de lições, com `etapa: "quiz"` fixa) mais `forma` e
// `habilidade`. O backend recebe o teste inteiro (todas as formas) em PUT /conteudo/modulos/:id/teste.

import type { ExercicioCompleto, Habilidade, StatusConteudo, TipoExercicio } from "@/lib/curso";
import {
  TIPOS,
  exercicioParaForm,
  exercicioParaPayload,
  exercicioVazio,
  novaChave,
  type ExercicioForm,
  type ExercicioPayload,
} from "./formulario";
import type { ItemTesteCompleto } from "./tipos";

/** Ordem das habilidades dentro de cada forma (é a ordem em que o aluno vê os itens). */
export const HABILIDADES_TESTE: Habilidade[] = ["gramatica_vocabulario", "leitura", "escrita"];

/** O ditado não entra em teste de módulo (a frase iria ao navegador antes da resposta). */
export const TIPOS_TESTE: TipoExercicio[] = TIPOS.filter((t) => t !== "dictation");

// Mesmas regras de backend/src/domain/testeModulo.ts. Mudou lá, mude aqui.
export const FORMAS_MINIMAS_TESTE = 2;
export const ITENS_MINIMOS_POR_FORMA = 15;

/** Resposta de GET/PUT /conteudo/modulos/:id/teste. */
export type TesteEdicao = {
  modulo: { id: number; slug: string; titulo: string; status: StatusConteudo };
  formas: { forma: number; itens: ItemTesteCompleto[] }[];
  /** O que falta para o módulo poder ser publicado (vazio = teste completo). */
  problemas: string[];
  /** Tentativas de alunos em andamento neste teste. */
  tentativasAbertas: number;
};

export type ItemTesteForm = ExercicioForm & { forma: number; habilidade: Habilidade };

export type ItemTestePayload = Omit<ExercicioPayload, "etapa" | "tagsErro"> & {
  forma: number;
  habilidade: Habilidade;
};

export type TesteForm = {
  /** Números das formas abertas no editor (inclui formas novas ainda sem itens). */
  formas: number[];
  itens: ItemTesteForm[];
};

export function itemTesteParaForm(item: ItemTesteCompleto): ItemTesteForm {
  const base = exercicioParaForm({ ...item, etapa: "quiz", tagsErro: null } as unknown as ExercicioCompleto);
  return { ...base, etapa: "quiz", tagsErro: "", forma: item.forma, habilidade: item.habilidade };
}

export function itemTesteVazio(forma: number, habilidade: Habilidade, tipo: TipoExercicio): ItemTesteForm {
  return { ...exercicioVazio("quiz", tipo), forma, habilidade };
}

export function itemTesteParaPayload(f: ItemTesteForm): ItemTestePayload {
  // Sem `etapa` e `tagsErro`: item de teste não tem esses campos
  const p = exercicioParaPayload(f);
  return {
    ...(p.id ? { id: p.id } : {}),
    forma: f.forma,
    habilidade: f.habilidade,
    tipo: p.tipo,
    enunciado: p.enunciado,
    explicacao: p.explicacao,
    conteudo: p.conteudo,
    gabarito: p.gabarito,
  };
}

/** Ordenação estável por forma e habilidade (a ordem dentro de cada grupo é preservada). */
export function ordenarItens<T extends { forma: number; habilidade: Habilidade }>(itens: T[]): T[] {
  return itens
    .map((item, i) => ({ item, i }))
    .sort(
      (a, b) =>
        a.item.forma - b.item.forma ||
        HABILIDADES_TESTE.indexOf(a.item.habilidade) - HABILIDADES_TESTE.indexOf(b.item.habilidade) ||
        a.i - b.i
    )
    .map((x) => x.item);
}

export function testeParaForm(t: TesteEdicao): TesteForm {
  const itens = t.formas.flatMap((f) => [...f.itens].sort((a, b) => a.ordem - b.ordem).map(itemTesteParaForm));
  const formas = [...new Set(t.formas.map((f) => f.forma))].sort((a, b) => a - b);
  return { formas: formas.length ? formas : [1], itens: ordenarItens(itens) };
}

export function testeParaPayload(f: TesteForm): { itens: ItemTestePayload[] } {
  return { itens: ordenarItens(f.itens).map(itemTesteParaPayload) };
}

/** Cópia de uma forma em outra: os itens ficam sem `id` (serão criados ao salvar). */
export function duplicarItens(itens: ItemTesteForm[], de: number, para: number): ItemTesteForm[] {
  return itens
    .filter((i) => i.forma === de)
    .map((i) => {
      const copia: ItemTesteForm = JSON.parse(JSON.stringify(i));
      delete copia.id;
      return { ...copia, chave: novaChave(), forma: para };
    });
}

const ROTULO_HABILIDADE: Record<Habilidade, string> = {
  gramatica_vocabulario: "gramática e vocabulário",
  leitura: "leitura",
  escrita: "escrita",
};

/**
 * O que falta para o teste poder ser publicado (vazio = completo). Mesma regra e mesmas mensagens de
 * `problemasDoTeste` no backend: só contam as formas que têm itens.
 */
export function problemasDoTeste(itens: { forma: number; habilidade: Habilidade }[]): string[] {
  const formas = new Map<number, Habilidade[]>();
  for (const i of itens) formas.set(i.forma, [...(formas.get(i.forma) ?? []), i.habilidade]);
  const problemas: string[] = [];
  if (formas.size < FORMAS_MINIMAS_TESTE)
    problemas.push(`O teste precisa de pelo menos ${FORMAS_MINIMAS_TESTE} formas (versões paralelas); tem ${formas.size}.`);
  for (const [forma, habilidades] of [...formas].sort((a, b) => a[0] - b[0])) {
    if (habilidades.length < ITENS_MINIMOS_POR_FORMA)
      problemas.push(`Forma ${forma}: ${habilidades.length} itens (mínimo ${ITENS_MINIMOS_POR_FORMA}).`);
    const faltam = HABILIDADES_TESTE.filter((h) => !habilidades.includes(h));
    if (faltam.length) problemas.push(`Forma ${forma}: falta ${faltam.map((h) => ROTULO_HABILIDADE[h]).join(", ")}.`);
  }
  return problemas;
}
