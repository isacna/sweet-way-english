// Redação corrigida pela professora (docs/plano-modalidades.md §3.4). Contrato em docs/api-curso.md ("Redação").
//  - Aluno (/curso/redacoes): vê as propostas publicadas, salva rascunho e envia; uma redação pendente por proposta.
//  - Professora (/professor/redacoes): fila de correção e rubrica de 0 a 5 em conteúdo, organização e linguagem.
//  - Conteúdo (/conteudo/redacoes): publicar ou despublicar as propostas.
import type { Response } from 'express';
import { z } from 'zod';
import { prisma } from '../../database/client.js';
import type { Prisma } from '../../database/generated/prisma/client.js';
import {
  REDACAO_MAX_CARACTERES,
  REDACAO_NOTA_MAXIMA,
  contarPalavras,
  percentualRedacao,
  problemaTamanho,
} from '../../domain/redacao.js';
import { ErroConflito, ErroNaoEncontrado, ErroValidacao } from '../../services/erros.js';
import type { AuthRequest } from '../../types/index.js';
import { id, validar } from '../validacao.js';
import { listaTextos, registrarEstudo } from './cursoApoio.js';

const paramsId = z.object({ id: id() });
const textoSchema = z.object({
  texto: z
    .string({ error: 'Escreva o texto' })
    .max(REDACAO_MAX_CARACTERES, `O texto pode ter até ${REDACAO_MAX_CARACTERES} caracteres`),
});
const nota = z
  .number({ error: `Dê uma nota de 0 a ${REDACAO_NOTA_MAXIMA} em cada critério` })
  .int(`Dê uma nota de 0 a ${REDACAO_NOTA_MAXIMA} em cada critério`)
  .min(0, `Dê uma nota de 0 a ${REDACAO_NOTA_MAXIMA} em cada critério`)
  .max(REDACAO_NOTA_MAXIMA, `Dê uma nota de 0 a ${REDACAO_NOTA_MAXIMA} em cada critério`);
const correcaoSchema = z.object({
  notaConteudo: nota,
  notaOrganizacao: nota,
  notaLinguagem: nota,
  comentario: z.string({ error: 'Escreva um comentário para o aluno' }).trim().min(1, 'Escreva um comentário para o aluno').max(5000),
});
const filtroSchema = z.object({ status: z.enum(['enviada', 'corrigida']).optional() });
const statusSchema = z.object({ status: z.enum(['rascunho', 'revisao', 'publicado'], { error: 'Status inválido' }) });

type PropostaLinha = {
  id: number;
  slug: string;
  nivelCodigo: string;
  titulo: string;
  enunciado: string;
  instrucoes: Prisma.JsonValue;
  minPalavras: number;
  maxPalavras: number;
};

function propostaPublica(p: PropostaLinha) {
  return {
    id: p.id,
    slug: p.slug,
    nivel: p.nivelCodigo,
    titulo: p.titulo,
    enunciado: p.enunciado,
    instrucoes: listaTextos(p.instrucoes),
    minPalavras: p.minPalavras,
    maxPalavras: p.maxPalavras,
  };
}

type RedacaoLinha = {
  id: number;
  texto: string;
  palavras: number;
  status: 'rascunho' | 'enviada' | 'corrigida';
  enviadaEm: Date | null;
  corrigidaEm: Date | null;
  notaConteudo: number | null;
  notaOrganizacao: number | null;
  notaLinguagem: number | null;
  comentario: string | null;
  atualizadoEm: Date;
  corretora?: { nome: string } | null;
};

function redacaoPublica(r: RedacaoLinha) {
  const corrigida = r.status === 'corrigida' && r.notaConteudo !== null && r.notaOrganizacao !== null && r.notaLinguagem !== null;
  return {
    id: r.id,
    texto: r.texto,
    palavras: r.palavras,
    status: r.status,
    enviadaEm: r.enviadaEm,
    atualizadoEm: r.atualizadoEm,
    correcao: corrigida
      ? {
          notaConteudo: r.notaConteudo!,
          notaOrganizacao: r.notaOrganizacao!,
          notaLinguagem: r.notaLinguagem!,
          percentual: percentualRedacao({
            notaConteudo: r.notaConteudo!,
            notaOrganizacao: r.notaOrganizacao!,
            notaLinguagem: r.notaLinguagem!,
          }),
          comentario: r.comentario ?? '',
          corrigidaEm: r.corrigidaEm,
          corretora: r.corretora?.nome ?? null,
        }
      : null,
  };
}

async function propostaPublicada(propostaId: number) {
  const p = await prisma.propostaRedacao.findFirst({ where: { id: propostaId, status: 'publicado' } });
  if (!p) throw new ErroNaoEncontrado('Proposta não encontrada');
  return p;
}

// ─── Aluno ──────────────────────────────────────────────────────────────────

export async function listarPropostas(req: AuthRequest, res: Response) {
  const [propostas, redacoes] = await Promise.all([
    prisma.propostaRedacao.findMany({ where: { status: 'publicado' }, orderBy: [{ nivelCodigo: 'asc' }, { ordem: 'asc' }] }),
    prisma.redacao.findMany({
      where: { usuarioId: req.user.id },
      orderBy: { atualizadoEm: 'desc' },
      select: { propostaId: true, status: true, notaConteudo: true, notaOrganizacao: true, notaLinguagem: true },
    }),
  ]);
  res.json(
    propostas.map((p) => {
      const doAluno = redacoes.filter((r) => r.propostaId === p.id);
      const ultimaCorrigida = doAluno.find((r) => r.status === 'corrigida');
      return {
        ...propostaPublica(p),
        // A mais recente define o estado: rascunho, aguardando correção (enviada) ou corrigida
        situacao: doAluno[0]?.status ?? null,
        ultimaNota:
          ultimaCorrigida && ultimaCorrigida.notaConteudo !== null && ultimaCorrigida.notaOrganizacao !== null && ultimaCorrigida.notaLinguagem !== null
            ? percentualRedacao({
                notaConteudo: ultimaCorrigida.notaConteudo,
                notaOrganizacao: ultimaCorrigida.notaOrganizacao,
                notaLinguagem: ultimaCorrigida.notaLinguagem,
              })
            : null,
      };
    }),
  );
}

/** A proposta e todas as redações do aluno para ela (a mais recente primeiro). */
export async function getProposta(req: AuthRequest, res: Response) {
  const { id: propostaId } = validar(paramsId, req.params);
  const p = await propostaPublicada(propostaId);
  const redacoes = await prisma.redacao.findMany({
    where: { usuarioId: req.user.id, propostaId },
    orderBy: { criadoEm: 'desc' },
    include: { corretora: { select: { nome: true } } },
  });
  res.json({ proposta: propostaPublica(p), redacoes: redacoes.map(redacaoPublica) });
}

async function redacaoEmAberto(usuarioId: number, propostaId: number) {
  return prisma.redacao.findFirst({
    where: { usuarioId, propostaId, status: { in: ['rascunho', 'enviada'] } },
    orderBy: { criadoEm: 'desc' },
  });
}

export async function salvarRascunho(req: AuthRequest, res: Response) {
  const { id: propostaId } = validar(paramsId, req.params);
  const { texto } = validar(textoSchema, req.body);
  await propostaPublicada(propostaId);
  const usuarioId = req.user.id;
  const aberta = await redacaoEmAberto(usuarioId, propostaId);
  if (aberta?.status === 'enviada') throw new ErroConflito('Sua redação já foi enviada e aguarda correção');
  const dados = { texto, palavras: contarPalavras(texto) };
  const r = aberta
    ? await prisma.redacao.update({ where: { id: aberta.id }, data: dados })
    : await prisma.redacao.create({ data: { ...dados, usuarioId, propostaId } });
  res.json(redacaoPublica(r));
}

export async function enviarRedacao(req: AuthRequest, res: Response) {
  const { id: propostaId } = validar(paramsId, req.params);
  const { texto } = validar(textoSchema, req.body);
  const p = await propostaPublicada(propostaId);
  const palavras = contarPalavras(texto);
  const problema = problemaTamanho(palavras, p.minPalavras, p.maxPalavras);
  if (problema === 'curto') throw new ErroValidacao(`Escreva pelo menos ${p.minPalavras} palavras (seu texto tem ${palavras})`);
  if (problema === 'longo') throw new ErroValidacao(`Seu texto passou muito do limite de ${p.maxPalavras} palavras (tem ${palavras})`);

  const usuarioId = req.user.id;
  const agora = new Date();
  const r = await prisma.$transaction(async (tx) => {
    const aberta = await tx.redacao.findFirst({
      where: { usuarioId, propostaId, status: { in: ['rascunho', 'enviada'] } },
      orderBy: { criadoEm: 'desc' },
    });
    if (aberta?.status === 'enviada') throw new ErroConflito('Sua redação já foi enviada e aguarda correção');
    const dados = { texto, palavras, status: 'enviada' as const, enviadaEm: agora };
    const salva = aberta
      ? await tx.redacao.update({ where: { id: aberta.id }, data: dados })
      : await tx.redacao.create({ data: { ...dados, usuarioId, propostaId } });
    await registrarEstudo(tx, usuarioId, 0, agora);
    return salva;
  });
  res.status(201).json(redacaoPublica(r));
}

// ─── Professora ─────────────────────────────────────────────────────────────

/** Fila de correção: as enviadas primeiro (mais antigas na frente), ou as corrigidas (mais recentes). */
export async function listarRedacoesProfessora(req: AuthRequest, res: Response) {
  const { status = 'enviada' } = validar(filtroSchema, req.query);
  const redacoes = await prisma.redacao.findMany({
    where: { status },
    orderBy: status === 'enviada' ? { enviadaEm: 'asc' } : { corrigidaEm: 'desc' },
    take: 200,
    include: {
      usuario: { select: { id: true, nome: true } },
      proposta: { select: { id: true, titulo: true, nivelCodigo: true } },
      corretora: { select: { nome: true } },
    },
  });
  res.json(
    redacoes.map((r) => ({
      id: r.id,
      status: r.status,
      palavras: r.palavras,
      enviadaEm: r.enviadaEm,
      corrigidaEm: r.corrigidaEm,
      aluno: r.usuario,
      proposta: { id: r.proposta.id, titulo: r.proposta.titulo, nivel: r.proposta.nivelCodigo },
      corretora: r.corretora?.nome ?? null,
    })),
  );
}

async function redacaoParaProfessora(redacaoId: number) {
  const r = await prisma.redacao.findUnique({
    where: { id: redacaoId },
    include: {
      usuario: { select: { id: true, nome: true } },
      proposta: true,
      corretora: { select: { nome: true } },
    },
  });
  // Rascunho é do aluno: a professora só vê o que foi enviado
  if (!r || r.status === 'rascunho') throw new ErroNaoEncontrado('Redação não encontrada');
  return r;
}

export async function getRedacaoProfessora(req: AuthRequest, res: Response) {
  const { id: redacaoId } = validar(paramsId, req.params);
  const r = await redacaoParaProfessora(redacaoId);
  res.json({ ...redacaoPublica(r), aluno: r.usuario, proposta: propostaPublica(r.proposta) });
}

/** Corrige (ou ajusta a correção de) uma redação enviada. */
export async function corrigirRedacao(req: AuthRequest, res: Response) {
  const { id: redacaoId } = validar(paramsId, req.params);
  const correcao = validar(correcaoSchema, req.body);
  await redacaoParaProfessora(redacaoId);
  const r = await prisma.redacao.update({
    where: { id: redacaoId },
    data: { ...correcao, status: 'corrigida', corrigidaEm: new Date(), corretoraId: req.user.id },
    include: { usuario: { select: { id: true, nome: true } }, proposta: true, corretora: { select: { nome: true } } },
  });
  res.json({ ...redacaoPublica(r), aluno: r.usuario, proposta: propostaPublica(r.proposta) });
}

// ─── Conteúdo (publicação das propostas) ────────────────────────────────────

export async function listarPropostasConteudo(_req: AuthRequest, res: Response) {
  const propostas = await prisma.propostaRedacao.findMany({
    orderBy: [{ nivelCodigo: 'asc' }, { ordem: 'asc' }],
    include: { _count: { select: { redacoes: true } } },
  });
  res.json(propostas.map((p) => ({ ...propostaPublica(p), status: p.status, totalRedacoes: p._count.redacoes })));
}

export async function alterarStatusProposta(req: AuthRequest, res: Response) {
  const { id: propostaId } = validar(paramsId, req.params);
  const { status } = validar(statusSchema, req.body);
  const existe = await prisma.propostaRedacao.findUnique({ where: { id: propostaId }, select: { id: true } });
  if (!existe) throw new ErroNaoEncontrado('Proposta não encontrada');
  const p = await prisma.propostaRedacao.update({ where: { id: propostaId }, data: { status }, select: { id: true, status: true } });
  res.json(p);
}
