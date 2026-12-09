// Apoio às modalidades além da trilha (docs/plano-modalidades.md): teste de nível, prática livre e simulados.
// Os conjuntos têm banco de itens próprio (Conjunto → ItemConjunto) e a mesma correção das lições.
import { z } from 'zod';
import type { Prisma } from '../../database/generated/prisma/client.js';
import { RespostaInvalida, type Resultado } from '../../domain/correcao.js';
import { ErroValidacao } from '../../services/erros.js';
import { corrigirOuZerar, respostaLimitada } from './cursoApoio.js';

/** `{ respostas: { [itemId]: resposta } }` — um conjunto tem dezenas de itens, não centenas. */
export const respostasSchema = z.object({
  respostas: z
    .record(z.string().max(20), respostaLimitada, { error: 'Envie as respostas' })
    .refine((r) => Object.keys(r).length <= 200, { message: 'Respostas demais' }),
});

export interface Secao {
  chave: string;
  titulo: string;
}

export function secoesDo(valor: Prisma.JsonValue): Secao[] {
  if (!Array.isArray(valor)) return [];
  return valor.flatMap((s) =>
    s && typeof s === 'object' && !Array.isArray(s) && typeof s.chave === 'string' && typeof s.titulo === 'string'
      ? [{ chave: s.chave, titulo: s.titulo }]
      : [],
  );
}

export interface ItemConjuntoLinha {
  id: number;
  ordem: number;
  secao: string;
  tipo: string;
  enunciado: string;
  conteudo: Prisma.JsonValue;
  gabarito: Prisma.JsonValue;
  explicacao: string;
}

/** Só o que pode ir ao navegador antes da resposta (sem gabarito nem explicação). */
export function itemConjuntoPublico(i: ItemConjuntoLinha) {
  return { id: i.id, ordem: i.ordem, secao: i.secao, tipo: i.tipo, enunciado: i.enunciado, conteudo: i.conteudo };
}

export type ResultadoItem = { itemId: number; secao: string } & Resultado;

/** Corrige todos os itens (sem resposta = errado). Resposta em formato errado → 400. */
export function corrigirItens(itens: ItemConjuntoLinha[], respostas: Record<string, unknown>): ResultadoItem[] {
  try {
    return itens.map((i) => ({ itemId: i.id, secao: i.secao, ...corrigirOuZerar(i, respostas[String(i.id)]) }));
  } catch (e) {
    if (e instanceof RespostaInvalida) throw new ErroValidacao(`Resposta inválida: ${e.message}`);
    throw e;
  }
}

export interface PontosSecao {
  chave: string;
  pontuacao: number;
  total: number;
  percentual: number;
}

/** Percentual geral e por seção, na ordem das seções do conjunto. */
export function avaliarPorSecao(resultados: ResultadoItem[], secoes: Secao[]) {
  const pontosPorSecao: PontosSecao[] = secoes.map((s) => {
    const daSecao = resultados.filter((r) => r.secao === s.chave);
    const pontuacao = daSecao.reduce((acc, r) => acc + r.pontuacao, 0);
    return {
      chave: s.chave,
      pontuacao,
      total: daSecao.length,
      percentual: daSecao.length ? Math.round((pontuacao / daSecao.length) * 100) : 0,
    };
  });
  const total = resultados.reduce((acc, r) => acc + r.pontuacao, 0);
  const percentual = resultados.length ? Math.round((total / resultados.length) * 100) : 0;
  const porSecao = Object.fromEntries(pontosPorSecao.filter((p) => p.total > 0).map((p) => [p.chave, p.percentual]));
  return { percentual, porSecao, pontosPorSecao };
}
