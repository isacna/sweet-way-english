// Teste de nível (docs/plano-modalidades.md §3.1). Contrato em docs/api-curso.md ("Teste de nível").
//  - Público: GET /nivelamento (itens sem gabarito) e POST /nivelamento/corrigir (só o resultado).
//  - Aluno: POST /curso/nivelamento grava a tentativa; POST /curso/nivelamento/aplicar escolhe o ponto de
//    partida da trilha. As respostas do visitante são reenviadas depois do login e corrigidas de novo aqui:
//    o navegador nunca diz qual foi o resultado.
import type { Request, Response } from 'express';
import { z } from 'zod';
import { prisma } from '../../database/client.js';
import type { Prisma } from '../../database/generated/prisma/client.js';
import { blocoDominado, calcularNivelamento } from '../../domain/nivelamento.js';
import { ErroConflito, ErroNaoEncontrado } from '../../services/erros.js';
import type { AuthRequest } from '../../types/index.js';
import { idCorpo, validar } from '../validacao.js';
import { obterPerfil } from './cursoApoio.js';
import { avaliarPorSecao, corrigirItens, itemConjuntoPublico, respostasSchema, secoesDo } from './modalidadesApoio.js';

async function carregarTeste() {
  const conjunto = await prisma.conjunto.findFirst({
    where: { tipo: 'nivelamento', status: 'publicado' },
    include: { itens: { orderBy: { ordem: 'asc' } } },
  });
  if (!conjunto) throw new ErroNaoEncontrado('O teste de nível ainda não está disponível');
  return conjunto;
}

type Teste = Awaited<ReturnType<typeof carregarTeste>>;

async function corrigirTeste(teste: Teste, respostas: Record<string, unknown>) {
  const secoes = secoesDo(teste.secoes);
  const resultados = corrigirItens(teste.itens, respostas);
  const { percentual, pontosPorSecao } = avaliarPorSecao(resultados, secoes);
  const blocos = pontosPorSecao.filter((p) => p.total > 0);
  const nivelamento = calcularNivelamento(blocos);
  const modulo = await prisma.modulo.findUnique({
    where: { slug: nivelamento.pontoPartida },
    select: { id: true, slug: true, titulo: true, nivel: { select: { codigo: true, nome: true } } },
  });
  return {
    percentual,
    blocos: blocos.map((b) => ({
      chave: b.chave,
      titulo: secoes.find((s) => s.chave === b.chave)?.titulo ?? b.chave,
      dominado: blocoDominado(b),
    })),
    ...nivelamento,
    modulo: modulo
      ? { id: modulo.id, slug: modulo.slug, titulo: modulo.titulo, nivel: modulo.nivel.codigo, nomeNivel: modulo.nivel.nome }
      : null,
  };
}

// ─── Público ────────────────────────────────────────────────────────────────

export async function getTesteNivel(_req: Request, res: Response) {
  const teste = await carregarTeste();
  res.json({
    titulo: teste.titulo,
    descricao: teste.descricao,
    minutos: teste.minutos,
    secoes: secoesDo(teste.secoes),
    itens: teste.itens.map(itemConjuntoPublico),
  });
}

export async function corrigirTesteNivelPublico(req: Request, res: Response) {
  const { respostas } = validar(respostasSchema, req.body);
  res.json(await corrigirTeste(await carregarTeste(), respostas));
}

// ─── Aluno ──────────────────────────────────────────────────────────────────

export async function enviarTesteNivel(req: AuthRequest, res: Response) {
  const { respostas } = validar(respostasSchema, req.body);
  const teste = await carregarTeste();
  const resultado = await corrigirTeste(teste, respostas);
  const agora = new Date();
  const tentativa = await prisma.tentativaConjunto.create({
    data: {
      usuarioId: req.user.id,
      conjuntoId: teste.id,
      itemIds: teste.itens.map((i) => i.id),
      respostas: respostas as Prisma.InputJsonObject,
      percentual: resultado.percentual,
      porSecao: Object.fromEntries(resultado.blocos.map((b) => [b.chave, b.dominado])),
      resultado: { pontoPartida: resultado.pontoPartida, moduloId: resultado.modulo?.id ?? null, nivel: resultado.nivel },
      iniciadaEm: agora,
      finalizadaEm: agora,
    },
  });
  res.status(201).json({ tentativaId: tentativa.id, ...resultado });
}

/** Último teste de nível do aluno e o ponto de partida em uso. */
export async function getMeuTesteNivel(req: AuthRequest, res: Response) {
  const usuarioId = req.user.id;
  const [ultima, perfil] = await Promise.all([
    prisma.tentativaConjunto.findFirst({
      where: { usuarioId, conjunto: { tipo: 'nivelamento' }, finalizadaEm: { not: null } },
      orderBy: { finalizadaEm: 'desc' },
      select: { id: true, percentual: true, resultado: true, finalizadaEm: true },
    }),
    prisma.perfilAprendiz.findUnique({
      where: { usuarioId },
      select: { pontoPartida: { select: { id: true, slug: true, titulo: true } } },
    }),
  ]);
  const resultado = (ultima?.resultado ?? null) as { pontoPartida?: string; moduloId?: number | null } | null;
  const modulo = resultado?.moduloId
    ? await prisma.modulo.findUnique({ where: { id: resultado.moduloId }, select: { id: true, slug: true, titulo: true } })
    : null;
  res.json({
    ultima: ultima
      ? { tentativaId: ultima.id, percentual: ultima.percentual, finalizadaEm: ultima.finalizadaEm, modulo }
      : null,
    pontoPartida: perfil?.pontoPartida ?? null,
  });
}

const aplicarSchema = z.union([
  z.object({ tentativaId: idCorpo('Tentativa inválida') }),
  z.object({ reiniciar: z.literal(true) }),
], { error: 'Envie tentativaId ou reiniciar: true' });

/** Usa o resultado de um teste de nível do próprio aluno como ponto de partida (ou volta ao início). */
export async function aplicarTesteNivel(req: AuthRequest, res: Response) {
  const corpo = validar(aplicarSchema, req.body);
  const usuarioId = req.user.id;
  let moduloId: number | null = null;
  if ('tentativaId' in corpo) {
    const tentativa = await prisma.tentativaConjunto.findUnique({
      where: { id: corpo.tentativaId },
      select: { usuarioId: true, resultado: true, conjunto: { select: { tipo: true } } },
    });
    if (!tentativa || tentativa.usuarioId !== usuarioId || tentativa.conjunto.tipo !== 'nivelamento')
      throw new ErroNaoEncontrado('Teste de nível não encontrado');
    const r = tentativa.resultado as { moduloId?: number | null } | null;
    if (!r?.moduloId) throw new ErroConflito('O módulo indicado por este teste não está disponível');
    moduloId = r.moduloId;
  }
  await obterPerfil(usuarioId);
  const perfil = await prisma.perfilAprendiz.update({
    where: { usuarioId },
    data: { pontoPartidaModuloId: moduloId },
    select: { pontoPartida: { select: { id: true, slug: true, titulo: true } } },
  });
  res.json({ pontoPartida: perfil.pontoPartida });
}
