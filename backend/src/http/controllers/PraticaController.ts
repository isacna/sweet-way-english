// Prática livre (docs/plano-modalidades.md §3.2). Contrato em docs/api-curso.md ("Prática livre").
// Atividades curtas fora da trilha, como as da Cambridge: filtradas por habilidade, nível e tempo. Cada item é
// verificado na hora (com explicação); ao terminar, a tentativa é gravada e a primeira conclusão com domínio dá XP.
import type { Response } from 'express';
import { z } from 'zod';
import { prisma } from '../../database/client.js';
import type { Prisma } from '../../database/generated/prisma/client.js';
import { PERCENTUAL_DOMINIO_MODALIDADE, XP } from '../../domain/progresso.js';
import { ErroNaoEncontrado } from '../../services/erros.js';
import type { AuthRequest } from '../../types/index.js';
import { id, validar } from '../validacao.js';
import { registrarEstudo, respostaLimitada } from './cursoApoio.js';
import { avaliarPorSecao, corrigirItens, itemConjuntoPublico, respostasSchema } from './modalidadesApoio.js';

const paramsId = z.object({ id: id() });
const respostaSchema = z.object({ resposta: respostaLimitada });

async function praticaPublicada(conjuntoId: number) {
  const c = await prisma.conjunto.findFirst({
    where: { id: conjuntoId, tipo: 'pratica', status: 'publicado' },
    include: { itens: { orderBy: { ordem: 'asc' } } },
  });
  if (!c) throw new ErroNaoEncontrado('Atividade não encontrada');
  return c;
}

/** Atividades publicadas, com o melhor resultado do aluno em cada uma. */
export async function listarPraticas(req: AuthRequest, res: Response) {
  const usuarioId = req.user.id;
  const [conjuntos, tentativas] = await Promise.all([
    prisma.conjunto.findMany({
      where: { tipo: 'pratica', status: 'publicado' },
      orderBy: [{ nivelCodigo: 'asc' }, { ordem: 'asc' }, { titulo: 'asc' }],
      include: { _count: { select: { itens: true } } },
    }),
    prisma.tentativaConjunto.findMany({
      where: { usuarioId, conjunto: { tipo: 'pratica' }, finalizadaEm: { not: null } },
      select: { conjuntoId: true, percentual: true },
    }),
  ]);
  const melhor = new Map<number, number>();
  for (const t of tentativas) melhor.set(t.conjuntoId, Math.max(melhor.get(t.conjuntoId) ?? 0, t.percentual ?? 0));
  res.json(
    conjuntos.map((c) => ({
      id: c.id,
      slug: c.slug,
      titulo: c.titulo,
      descricao: c.descricao,
      nivel: c.nivelCodigo,
      habilidade: c.habilidade,
      minutos: c.minutos,
      totalItens: c._count.itens,
      melhorPercentual: melhor.get(c.id) ?? null,
      concluida: (melhor.get(c.id) ?? 0) >= PERCENTUAL_DOMINIO_MODALIDADE,
    })),
  );
}

export async function getPratica(req: AuthRequest, res: Response) {
  const { id: conjuntoId } = validar(paramsId, req.params);
  const c = await praticaPublicada(conjuntoId);
  res.json({
    id: c.id,
    titulo: c.titulo,
    descricao: c.descricao,
    nivel: c.nivelCodigo,
    habilidade: c.habilidade,
    minutos: c.minutos,
    itens: c.itens.map(itemConjuntoPublico),
  });
}

/** Corrige um item na hora (resposta esperada + explicação). Não dá XP, mas conta como estudo do dia. */
export async function verificarItemPratica(req: AuthRequest, res: Response) {
  const { id: itemId } = validar(paramsId, req.params);
  const { resposta } = validar(respostaSchema, req.body);
  const item = await prisma.itemConjunto.findUnique({
    where: { id: itemId },
    include: { conjunto: { select: { tipo: true, status: true } } },
  });
  if (!item || item.conjunto.tipo !== 'pratica' || item.conjunto.status !== 'publicado')
    throw new ErroNaoEncontrado('Item não encontrado');
  const [resultado] = corrigirItens([item], { [String(item.id)]: resposta });
  await prisma.$transaction((tx) => registrarEstudo(tx, req.user.id, 0));
  const { itemId: _i, secao: _s, ...publico } = resultado;
  res.json(publico);
}

/** Fecha a atividade: grava a tentativa e dá XP na primeira vez que o aluno atinge o domínio. */
export async function concluirPratica(req: AuthRequest, res: Response) {
  const { id: conjuntoId } = validar(paramsId, req.params);
  const { respostas } = validar(respostasSchema, req.body);
  const c = await praticaPublicada(conjuntoId);
  // Ditado sem resposta = pulado (navegador sem voz em inglês): fica fora da nota, como nas lições, onde o
  // ditado nem entra no mini-quiz. Os outros itens sem resposta contam como errados.
  const itens = c.itens.filter((i) => i.tipo !== 'dictation' || respostas[String(i.id)] !== undefined);
  const resultados = corrigirItens(itens, respostas);
  const { percentual } = avaliarPorSecao(resultados, [{ chave: c.itens[0]?.secao ?? 'pratica', titulo: '' }]);
  const concluida = percentual >= PERCENTUAL_DOMINIO_MODALIDADE;
  const usuarioId = req.user.id;
  const agora = new Date();

  const xpGanho = await prisma.$transaction(async (tx) => {
    const jaConcluida = await tx.tentativaConjunto.count({
      where: { usuarioId, conjuntoId, percentual: { gte: PERCENTUAL_DOMINIO_MODALIDADE } },
    });
    await tx.tentativaConjunto.create({
      data: {
        usuarioId,
        conjuntoId,
        itemIds: c.itens.map((i) => i.id),
        respostas: respostas as Prisma.InputJsonObject,
        percentual,
        iniciadaEm: agora,
        finalizadaEm: agora,
      },
    });
    const xp = concluida && jaConcluida === 0 ? XP.praticaConcluida : 0;
    await registrarEstudo(tx, usuarioId, xp, agora);
    return xp;
  });

  res.json({ percentual, concluida, xpGanho, resultados });
}
