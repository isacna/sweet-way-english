// Simulados (docs/plano-modalidades.md §3.3). Contrato em docs/api-curso.md ("Simulados").
// Prova com tempo, no formato de exame, sem efeito na trilha. Iniciar grava a tentativa com o prazo; finalizar
// corrige tudo e devolve a revisão completa. Entrega fora do prazo (com tolerância) é corrigida, mas marcada.
import type { Response } from 'express';
import { z } from 'zod';
import { prisma } from '../../database/client.js';
import type { Prisma } from '../../database/generated/prisma/client.js';
import { PERCENTUAL_DOMINIO_MODALIDADE, XP } from '../../domain/progresso.js';
import { ErroConflito, ErroNaoEncontrado } from '../../services/erros.js';
import type { AuthRequest } from '../../types/index.js';
import { id, validar } from '../validacao.js';
import { listaNumeros, registrarEstudo } from './cursoApoio.js';
import { avaliarPorSecao, corrigirItens, itemConjuntoPublico, respostasSchema, secoesDo } from './modalidadesApoio.js';

const paramsId = z.object({ id: id() });
const MINUTO_MS = 60_000;
/** Tolerância para a entrega depois do prazo (rede lenta, envio automático no último segundo). */
export const TOLERANCIA_PRAZO_MS = 2 * MINUTO_MS;

/** Simulados publicados e o histórico do aluno em cada um. */
export async function listarSimulados(req: AuthRequest, res: Response) {
  const usuarioId = req.user.id;
  const [conjuntos, tentativas] = await Promise.all([
    prisma.conjunto.findMany({
      where: { tipo: 'simulado', status: 'publicado' },
      orderBy: [{ nivelCodigo: 'asc' }, { ordem: 'asc' }, { titulo: 'asc' }],
      include: { _count: { select: { itens: true } } },
    }),
    prisma.tentativaConjunto.findMany({
      where: { usuarioId, conjunto: { tipo: 'simulado' } },
      orderBy: { iniciadaEm: 'desc' },
      select: { id: true, conjuntoId: true, percentual: true, noTempo: true, prazoEm: true, iniciadaEm: true, finalizadaEm: true },
    }),
  ]);
  const agora = Date.now();
  res.json(
    conjuntos.map((c) => {
      const doSimulado = tentativas.filter((t) => t.conjuntoId === c.id);
      const finalizadas = doSimulado.filter((t) => t.finalizadaEm);
      const aberta = doSimulado.find((t) => !t.finalizadaEm && t.prazoEm && t.prazoEm.getTime() + TOLERANCIA_PRAZO_MS > agora);
      return {
        id: c.id,
        slug: c.slug,
        titulo: c.titulo,
        descricao: c.descricao,
        nivel: c.nivelCodigo,
        tempoLimiteMin: c.tempoLimiteMin,
        totalItens: c._count.itens,
        secoes: secoesDo(c.secoes),
        melhorPercentual: finalizadas.length ? Math.max(...finalizadas.map((t) => t.percentual ?? 0)) : null,
        tentativas: finalizadas.map((t) => ({
          id: t.id,
          percentual: t.percentual,
          noTempo: t.noTempo,
          finalizadaEm: t.finalizadaEm,
        })),
        emAndamento: aberta ? { tentativaId: aberta.id, prazoEm: aberta.prazoEm } : null,
      };
    }),
  );
}

function provaPublica(
  c: { secoes: Prisma.JsonValue; tempoLimiteMin: number | null; titulo: string },
  itens: Parameters<typeof itemConjuntoPublico>[0][],
  t: { id: number; prazoEm: Date | null },
) {
  return {
    tentativaId: t.id,
    titulo: c.titulo,
    tempoLimiteMin: c.tempoLimiteMin,
    prazoEm: t.prazoEm,
    secoes: secoesDo(c.secoes),
    itens: itens.map(itemConjuntoPublico),
  };
}

/** Itens na ordem em que foram apresentados (os apagados por uma reimportação ficam de fora). */
async function itensDaTentativa(ids: number[]) {
  const itens = await prisma.itemConjunto.findMany({ where: { id: { in: ids } } });
  const porId = new Map(itens.map((i) => [i.id, i]));
  return ids.map((i) => porId.get(i)).filter((i): i is NonNullable<typeof i> => Boolean(i));
}

/** Começa (201) ou retoma (200) a prova. Uma tentativa aberta e vencida é encerrada sem nota. */
export async function iniciarSimulado(req: AuthRequest, res: Response) {
  const { id: conjuntoId } = validar(paramsId, req.params);
  const usuarioId = req.user.id;
  const c = await prisma.conjunto.findFirst({
    where: { id: conjuntoId, tipo: 'simulado', status: 'publicado' },
    include: { itens: { orderBy: { ordem: 'asc' } } },
  });
  if (!c) throw new ErroNaoEncontrado('Simulado não encontrado');
  const agora = new Date();

  const aberta = await prisma.tentativaConjunto.findFirst({
    where: { usuarioId, conjuntoId, finalizadaEm: null },
    orderBy: { iniciadaEm: 'desc' },
  });
  if (aberta) {
    if (aberta.prazoEm && aberta.prazoEm.getTime() + TOLERANCIA_PRAZO_MS > agora.getTime()) {
      res.json(provaPublica(c, await itensDaTentativa(listaNumeros(aberta.itemIds)), aberta));
      return;
    }
    // Abandonada: fecha sem nota para não ficar "em andamento" para sempre
    await prisma.tentativaConjunto.updateMany({
      where: { id: aberta.id, finalizadaEm: null },
      data: { finalizadaEm: agora, noTempo: false },
    });
  }

  const tentativa = await prisma.tentativaConjunto.create({
    data: {
      usuarioId,
      conjuntoId,
      itemIds: c.itens.map((i) => i.id),
      prazoEm: new Date(agora.getTime() + (c.tempoLimiteMin ?? c.minutos) * MINUTO_MS),
      iniciadaEm: agora,
    },
  });
  res.status(201).json(provaPublica(c, c.itens, tentativa));
}

async function tentativaDoAluno(req: AuthRequest) {
  const { id: tentativaId } = validar(paramsId, req.params);
  const t = await prisma.tentativaConjunto.findUnique({
    where: { id: tentativaId },
    include: { conjunto: { select: { id: true, tipo: true, titulo: true, secoes: true } } },
  });
  if (!t || t.usuarioId !== req.user.id || t.conjunto.tipo !== 'simulado') throw new ErroNaoEncontrado('Tentativa não encontrada');
  return t;
}

function revisao(
  t: Awaited<ReturnType<typeof tentativaDoAluno>>,
  itens: Awaited<ReturnType<typeof itensDaTentativa>>,
  respostas: Record<string, unknown>,
) {
  const secoes = secoesDo(t.conjunto.secoes);
  const resultados = corrigirItens(itens, respostas);
  const { percentual, porSecao, pontosPorSecao } = avaliarPorSecao(resultados, secoes);
  return {
    percentual,
    porSecao,
    secoes: pontosPorSecao
      .filter((p) => p.total > 0)
      .map((p) => ({ chave: p.chave, titulo: secoes.find((s) => s.chave === p.chave)?.titulo ?? p.chave, percentual: p.percentual })),
    itens: itens.map(itemConjuntoPublico),
    resultados,
  };
}

export async function finalizarSimulado(req: AuthRequest, res: Response) {
  const { respostas } = validar(respostasSchema, req.body);
  const t = await tentativaDoAluno(req);
  if (t.finalizadaEm) throw new ErroConflito('Esta tentativa já foi finalizada');
  const itens = await itensDaTentativa(listaNumeros(t.itemIds));
  const r = revisao(t, itens, respostas);
  const agora = new Date();
  const noTempo = !t.prazoEm || agora.getTime() <= t.prazoEm.getTime() + TOLERANCIA_PRAZO_MS;
  const usuarioId = req.user.id;

  const xpGanho = await prisma.$transaction(async (tx) => {
    const jaConcluido = await tx.tentativaConjunto.count({
      where: { usuarioId, conjuntoId: t.conjunto.id, noTempo: true, percentual: { gte: PERCENTUAL_DOMINIO_MODALIDADE } },
    });
    // `finalizadaEm: null` no filtro impede finalizar a mesma tentativa duas vezes em paralelo
    const { count } = await tx.tentativaConjunto.updateMany({
      where: { id: t.id, finalizadaEm: null },
      data: {
        respostas: respostas as Prisma.InputJsonObject,
        percentual: r.percentual,
        porSecao: r.porSecao,
        noTempo,
        finalizadaEm: agora,
      },
    });
    if (count === 0) return null;
    const xp = noTempo && r.percentual >= PERCENTUAL_DOMINIO_MODALIDADE && jaConcluido === 0 ? XP.simuladoConcluido : 0;
    await registrarEstudo(tx, usuarioId, xp, agora);
    return xp;
  });
  if (xpGanho === null) throw new ErroConflito('Esta tentativa já foi finalizada');

  res.json({ tentativaId: t.id, titulo: t.conjunto.titulo, noTempo, xpGanho, respostas, ...r });
}

/** Revisão de uma tentativa já finalizada (histórico). */
export async function getTentativaSimulado(req: AuthRequest, res: Response) {
  const t = await tentativaDoAluno(req);
  if (!t.finalizadaEm) throw new ErroConflito('Esta tentativa ainda está em andamento');
  const respostas = (t.respostas ?? {}) as Record<string, unknown>;
  const itens = await itensDaTentativa(listaNumeros(t.itemIds));
  res.json({ tentativaId: t.id, titulo: t.conjunto.titulo, noTempo: t.noTempo, respostas, ...revisao(t, itens, respostas) });
}
