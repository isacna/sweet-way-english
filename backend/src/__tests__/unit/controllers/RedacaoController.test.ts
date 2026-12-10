import { describe, it, expect, vi, beforeEach } from 'vitest';
import path from 'path';

const prismaMock = vi.hoisted(() => {
  const m = {
    propostaRedacao: { findFirst: vi.fn(), findMany: vi.fn(), findUnique: vi.fn(), update: vi.fn() },
    redacao: { findMany: vi.fn(), findFirst: vi.fn(), findUnique: vi.fn(), create: vi.fn(), update: vi.fn() },
    perfilAprendiz: { createMany: vi.fn(), findUniqueOrThrow: vi.fn(), update: vi.fn() },
    $queryRaw: vi.fn(),
    $transaction: vi.fn(),
  };
  return m;
});

vi.mock('../../../database/client.js', () => ({ prisma: prismaMock }));

import { contarPalavras, percentualRedacao, problemaTamanho } from '../../../domain/redacao.js';
import { arquivoPropostas, lerPropostas } from '../../../domain/conteudo/redacoes.js';
import { DIRETORIO_MODALIDADES } from '../../../domain/conteudo/modalidades.js';
import {
  corrigirRedacao,
  enviarRedacao,
  getRedacaoProfessora,
  listarPropostas,
  salvarRascunho,
} from '../../../http/controllers/RedacaoController.js';
import { executar, mockReq, mockRes, studentReq } from '../../helpers/mockReqRes.js';

const proposta = {
  id: 4,
  slug: 'a1-x',
  nivelCodigo: 'A1',
  titulo: 'Apresente-se',
  enunciado: 'E',
  instrucoes: ['Diga seu nome'],
  minPalavras: 5,
  maxPalavras: 10,
  status: 'publicado',
};
const redacao = (extra: object = {}) => ({
  id: 70,
  usuarioId: 10,
  propostaId: 4,
  texto: 'My name is Ana and I am from Recife.',
  palavras: 9,
  status: 'enviada',
  enviadaEm: new Date(),
  corrigidaEm: null,
  notaConteudo: null,
  notaOrganizacao: null,
  notaLinguagem: null,
  comentario: null,
  atualizadoEm: new Date(),
  usuario: { id: 10, nome: 'Ana' },
  proposta,
  corretora: null,
  ...extra,
});
const corpo = (res: any) => res.json.mock.calls[0][0];

beforeEach(() => {
  vi.clearAllMocks();
  prismaMock.$transaction.mockImplementation((fn: (tx: unknown) => unknown) => fn(prismaMock));
  prismaMock.propostaRedacao.findFirst.mockResolvedValue(proposta);
  prismaMock.perfilAprendiz.findUniqueOrThrow.mockResolvedValue({ ofensivaAtual: 0, ofensivaMaxima: 0, ultimoEstudoEm: null, xpDoDia: 0, onboardingEm: null });
});

describe('domain/redacao', () => {
  it('counts words with apostrophes and hyphens as one', () => {
    expect(contarPalavras("I don't like well-known places, OK?")).toBe(6);
    expect(contarPalavras('   ')).toBe(0);
    expect(contarPalavras('Olá, você é ótimo')).toBe(4);
  });

  it('refuses short texts and very long ones', () => {
    expect(problemaTamanho(4, 5, 10)).toBe('curto');
    expect(problemaTamanho(15, 5, 10)).toBeNull();
    expect(problemaTamanho(16, 5, 10)).toBe('longo');
  });

  it('turns the rubric into a percentage', () => {
    expect(percentualRedacao({ notaConteudo: 5, notaOrganizacao: 4, notaLinguagem: 3 })).toBe(80);
  });

  it('validates the essay prompts file', () => {
    const { propostas, erros } = lerPropostas(arquivoPropostas(path.resolve(DIRETORIO_MODALIDADES)));
    expect(erros).toEqual([]);
    expect(propostas.length).toBeGreaterThan(0);
  });
});

describe('RedacaoController (student)', () => {
  it('lists published prompts with the latest state and grade', async () => {
    prismaMock.propostaRedacao.findMany.mockResolvedValue([proposta]);
    prismaMock.redacao.findMany.mockResolvedValue([
      { propostaId: 4, status: 'rascunho', notaConteudo: null, notaOrganizacao: null, notaLinguagem: null },
      { propostaId: 4, status: 'corrigida', notaConteudo: 5, notaOrganizacao: 5, notaLinguagem: 5 },
    ]);
    const res = mockRes();
    await executar(listarPropostas, studentReq(), res);
    expect(corpo(res)[0]).toMatchObject({ id: 4, situacao: 'rascunho', ultimaNota: 100, instrucoes: ['Diga seu nome'] });
  });

  it('saves a draft with the word count', async () => {
    prismaMock.redacao.findFirst.mockResolvedValue(null);
    prismaMock.redacao.create.mockImplementation(({ data }: any) => Promise.resolve(redacao({ ...data, status: 'rascunho' })));
    const res = mockRes();
    await executar(salvarRascunho, studentReq({ params: { id: '4' } as any, body: { texto: 'Hello there my friend' } }), res);
    expect(prismaMock.redacao.create.mock.calls[0][0].data).toMatchObject({ palavras: 4, usuarioId: 10, propostaId: 4 });
  });

  it('does not edit an essay waiting for correction', async () => {
    prismaMock.redacao.findFirst.mockResolvedValue(redacao());
    const res = mockRes();
    await executar(salvarRascunho, studentReq({ params: { id: '4' } as any, body: { texto: 'x' } }), res);
    expect(res.status).toHaveBeenCalledWith(409);
  });

  it('refuses to send a text below the minimum', async () => {
    const res = mockRes();
    await executar(enviarRedacao, studentReq({ params: { id: '4' } as any, body: { texto: 'Too short' } }), res);
    expect(res.status).toHaveBeenCalledWith(400);
    expect(corpo(res).error).toMatch(/pelo menos 5 palavras/);
  });

  it('sends the draft for correction and counts the study day', async () => {
    prismaMock.redacao.findFirst.mockResolvedValue(redacao({ status: 'rascunho' }));
    prismaMock.redacao.update.mockImplementation(({ data }: any) => Promise.resolve(redacao(data)));
    const res = mockRes();
    await executar(enviarRedacao, studentReq({ params: { id: '4' } as any, body: { texto: 'My name is Ana and I live in Recife.' } }), res);
    expect(res.status).toHaveBeenCalledWith(201);
    expect(prismaMock.redacao.update.mock.calls[0][0].data).toMatchObject({ status: 'enviada', palavras: 9 });
    expect(prismaMock.perfilAprendiz.update).toHaveBeenCalled();
  });

  it('answers 404 for an unpublished prompt', async () => {
    prismaMock.propostaRedacao.findFirst.mockResolvedValue(null);
    const res = mockRes();
    await executar(enviarRedacao, studentReq({ params: { id: '4' } as any, body: { texto: 'a b c d e f' } }), res);
    expect(res.status).toHaveBeenCalledWith(404);
  });
});

describe('RedacaoController (teacher)', () => {
  it('never shows a draft to the teacher', async () => {
    prismaMock.redacao.findUnique.mockResolvedValue(redacao({ status: 'rascunho' }));
    const res = mockRes();
    await executar(getRedacaoProfessora, mockReq({ params: { id: '70' } as any }), res);
    expect(res.status).toHaveBeenCalledWith(404);
  });

  it('grades with the rubric and records who graded', async () => {
    prismaMock.redacao.findUnique.mockResolvedValue(redacao());
    prismaMock.redacao.update.mockImplementation(({ data }: any) => Promise.resolve(redacao({ ...data, corretora: { nome: 'Prof' } })));
    const res = mockRes();
    await executar(
      corrigirRedacao,
      mockReq({ params: { id: '70' } as any, body: { notaConteudo: 4, notaOrganizacao: 3, notaLinguagem: 5, comentario: 'Muito bom!' } }),
      res,
    );
    expect(prismaMock.redacao.update.mock.calls[0][0].data).toMatchObject({ status: 'corrigida', corretoraId: 1 });
    expect(corpo(res).correcao).toMatchObject({ percentual: 80, comentario: 'Muito bom!', corretora: 'Prof' });
  });

  it('refuses grades outside 0–5 and an empty comment', async () => {
    const res = mockRes();
    await executar(
      corrigirRedacao,
      mockReq({ params: { id: '70' } as any, body: { notaConteudo: 6, notaOrganizacao: 3, notaLinguagem: 5, comentario: 'ok' } }),
      res,
    );
    expect(res.status).toHaveBeenCalledWith(400);
    const res2 = mockRes();
    await executar(
      corrigirRedacao,
      mockReq({ params: { id: '70' } as any, body: { notaConteudo: 1, notaOrganizacao: 3, notaLinguagem: 5, comentario: '  ' } }),
      res2,
    );
    expect(res2.status).toHaveBeenCalledWith(400);
  });
});
