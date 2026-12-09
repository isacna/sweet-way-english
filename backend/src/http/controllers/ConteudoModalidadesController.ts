// Professora: revisão e publicação dos conjuntos das modalidades (teste de nível, prática livre, simulados).
// O conteúdo é global, como o da trilha: qualquer professora revisa e publica. Edição na v1: pelos arquivos
// JSON em prisma/conteudo/modalidades (docs/plano-modalidades.md §2).
import type { Response } from 'express';
import { z } from 'zod';
import { prisma } from '../../database/client.js';
import { ErroNaoEncontrado } from '../../services/erros.js';
import type { AuthRequest } from '../../types/index.js';
import { id, validar } from '../validacao.js';
import { secoesDo } from './modalidadesApoio.js';

const paramsId = z.object({ id: id() });
const statusSchema = z.object({
  status: z.enum(['rascunho', 'revisao', 'publicado'], { error: 'Status inválido' }),
});

export async function listarConjuntos(_req: AuthRequest, res: Response) {
  const conjuntos = await prisma.conjunto.findMany({
    orderBy: [{ tipo: 'asc' }, { nivelCodigo: 'asc' }, { ordem: 'asc' }, { titulo: 'asc' }],
    include: { _count: { select: { itens: true, tentativas: true } } },
  });
  res.json(
    conjuntos.map((c) => ({
      id: c.id,
      tipo: c.tipo,
      slug: c.slug,
      titulo: c.titulo,
      descricao: c.descricao,
      nivel: c.nivelCodigo,
      habilidade: c.habilidade,
      minutos: c.minutos,
      tempoLimiteMin: c.tempoLimiteMin,
      status: c.status,
      totalItens: c._count.itens,
      totalTentativas: c._count.tentativas,
    })),
  );
}

/** Conjunto completo, com gabarito e explicação (só para a professora). */
export async function getConjunto(req: AuthRequest, res: Response) {
  const { id: conjuntoId } = validar(paramsId, req.params);
  const c = await prisma.conjunto.findUnique({
    where: { id: conjuntoId },
    include: { itens: { orderBy: { ordem: 'asc' } } },
  });
  if (!c) throw new ErroNaoEncontrado('Conjunto não encontrado');
  const secoes = secoesDo(c.secoes);
  res.json({
    id: c.id,
    tipo: c.tipo,
    slug: c.slug,
    titulo: c.titulo,
    descricao: c.descricao,
    nivel: c.nivelCodigo,
    habilidade: c.habilidade,
    minutos: c.minutos,
    tempoLimiteMin: c.tempoLimiteMin,
    status: c.status,
    secoes: secoes.map((s) => ({
      ...s,
      itens: c.itens
        .filter((i) => i.secao === s.chave)
        .map((i) => ({
          id: i.id,
          ordem: i.ordem,
          tipo: i.tipo,
          enunciado: i.enunciado,
          conteudo: i.conteudo,
          gabarito: i.gabarito,
          explicacao: i.explicacao,
        })),
    })),
  });
}

export async function alterarStatusConjunto(req: AuthRequest, res: Response) {
  const { id: conjuntoId } = validar(paramsId, req.params);
  const { status } = validar(statusSchema, req.body);
  const existe = await prisma.conjunto.findUnique({ where: { id: conjuntoId }, select: { id: true } });
  if (!existe) throw new ErroNaoEncontrado('Conjunto não encontrado');
  const c = await prisma.conjunto.update({ where: { id: conjuntoId }, data: { status }, select: { id: true, status: true } });
  res.json(c);
}
