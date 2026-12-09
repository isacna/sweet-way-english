import { describe, it, expect, vi, beforeEach } from 'vitest';

const prismaMock = vi.hoisted(() => ({
  conjunto: { findFirst: vi.fn() },
  modulo: { findUnique: vi.fn() },
  tentativaConjunto: { create: vi.fn(), findUnique: vi.fn(), findFirst: vi.fn() },
  perfilAprendiz: { createMany: vi.fn(), findUniqueOrThrow: vi.fn(), findUnique: vi.fn(), update: vi.fn() },
}));

vi.mock('../../../database/client.js', () => ({ prisma: prismaMock }));

import {
  aplicarTesteNivel,
  corrigirTesteNivelPublico,
  enviarTesteNivel,
  getTesteNivel,
} from '../../../http/controllers/NivelamentoController.js';
import { executar, mockReq, mockRes, studentReq } from '../../helpers/mockReqRes.js';

// Dois blocos de 3 itens mcq; a resposta certa é sempre a opção 0
const item = (id: number, secao: string) => ({
  id,
  ordem: id,
  secao,
  tipo: 'mcq',
  enunciado: 'Escolha.',
  conteudo: { texto: `frase ${id}`, opcoes: ['certa', 'errada'] },
  gabarito: { correta: 0 },
  explicacao: 'Explicação secreta',
});
const teste = {
  id: 7,
  titulo: 'Teste de nível',
  descricao: 'Desc',
  minutos: 15,
  secoes: [
    { chave: 'a1-m01', titulo: 'Bloco 1' },
    { chave: 'a1-m03', titulo: 'Bloco 2' },
  ],
  itens: [item(1, 'a1-m01'), item(2, 'a1-m01'), item(3, 'a1-m01'), item(4, 'a1-m03'), item(5, 'a1-m03'), item(6, 'a1-m03')],
};
const moduloM03 = { id: 33, slug: 'a1-m03', titulo: 'Where I am from', nivel: { codigo: 'A1', nome: 'Básico 1' } };

/** Acerta os itens indicados e erra os outros. */
const respostas = (certos: number[]) => Object.fromEntries(teste.itens.map((i) => [String(i.id), certos.includes(i.id) ? 0 : 1]));

beforeEach(() => {
  vi.clearAllMocks();
  prismaMock.conjunto.findFirst.mockResolvedValue(teste);
  prismaMock.modulo.findUnique.mockImplementation(({ where }: any) => Promise.resolve(where.slug === 'a1-m03' ? moduloM03 : null));
});

describe('getTesteNivel (public)', () => {
  it('returns the items without answer keys or explanations', async () => {
    const res = mockRes();
    await executar(getTesteNivel, mockReq({ user: undefined as any }), res);
    const corpo = (res.json as any).mock.calls[0][0];
    expect(corpo.itens).toHaveLength(6);
    expect(JSON.stringify(corpo)).not.toMatch(/gabarito|correta|secreta/);
    expect(corpo.secoes.map((s: any) => s.chave)).toEqual(['a1-m01', 'a1-m03']);
  });

  it('answers 404 when the test is not published', async () => {
    prismaMock.conjunto.findFirst.mockResolvedValue(null);
    const res = mockRes();
    await executar(getTesteNivel, mockReq(), res);
    expect(res.status).toHaveBeenCalledWith(404);
  });
});

describe('corrigirTesteNivelPublico', () => {
  it('recommends the first block that was not mastered, without revealing answers', async () => {
    const res = mockRes();
    await executar(corrigirTesteNivelPublico, mockReq({ body: { respostas: respostas([1, 2, 3, 4]) } }), res);
    const corpo = (res.json as any).mock.calls[0][0];
    expect(corpo).toMatchObject({ pontoPartida: 'a1-m03', nivel: 'A1', blocosDominados: 1, percentual: 67 });
    expect(corpo.modulo).toMatchObject({ id: 33, titulo: 'Where I am from', nivel: 'A1' });
    expect(corpo.blocos.map((b: any) => b.dominado)).toEqual([true, false]);
    expect(JSON.stringify(corpo)).not.toMatch(/respostaEsperada|secreta|certa/);
  });

  it('treats a missing answer as wrong', async () => {
    const res = mockRes();
    await executar(corrigirTesteNivelPublico, mockReq({ body: { respostas: {} } }), res);
    expect((res.json as any).mock.calls[0][0]).toMatchObject({ pontoPartida: 'a1-m01', blocosDominados: 0, percentual: 0 });
  });

  it('answers 400 for a malformed answer', async () => {
    const res = mockRes();
    await executar(corrigirTesteNivelPublico, mockReq({ body: { respostas: { '1': 'texto' } } }), res);
    expect(res.status).toHaveBeenCalledWith(400);
  });

  it('answers 400 without answers', async () => {
    const res = mockRes();
    await executar(corrigirTesteNivelPublico, mockReq({ body: {} }), res);
    expect(res.status).toHaveBeenCalledWith(400);
  });
});

describe('enviarTesteNivel (student)', () => {
  it('grades again on the server and stores a finished attempt', async () => {
    prismaMock.tentativaConjunto.create.mockResolvedValue({ id: 99 });
    const res = mockRes();
    await executar(enviarTesteNivel, studentReq({ body: { respostas: respostas([1, 2, 4]) } }), res);
    expect(res.status).toHaveBeenCalledWith(201);
    const dados = prismaMock.tentativaConjunto.create.mock.calls[0][0].data;
    expect(dados).toMatchObject({ usuarioId: 10, conjuntoId: 7, itemIds: [1, 2, 3, 4, 5, 6], percentual: 50 });
    expect(dados.resultado).toEqual({ pontoPartida: 'a1-m03', moduloId: 33, nivel: 'A1' });
    expect(dados.finalizadaEm).toBeInstanceOf(Date);
    expect((res.json as any).mock.calls[0][0]).toMatchObject({ tentativaId: 99, pontoPartida: 'a1-m03' });
  });
});

describe('aplicarTesteNivel', () => {
  const tentativa = { usuarioId: 10, resultado: { moduloId: 33 }, conjunto: { tipo: 'nivelamento' } };

  beforeEach(() => {
    prismaMock.perfilAprendiz.update.mockResolvedValue({ pontoPartida: { id: 33, slug: 'a1-m03', titulo: 'Where I am from' } });
  });

  it("sets the starting point from the student's own attempt", async () => {
    prismaMock.tentativaConjunto.findUnique.mockResolvedValue(tentativa);
    const res = mockRes();
    await executar(aplicarTesteNivel, studentReq({ body: { tentativaId: 5 } }), res);
    expect(prismaMock.perfilAprendiz.createMany).toHaveBeenCalled();
    expect(prismaMock.perfilAprendiz.update).toHaveBeenCalledWith(
      expect.objectContaining({ where: { usuarioId: 10 }, data: { pontoPartidaModuloId: 33 } }),
    );
    expect((res.json as any).mock.calls[0][0].pontoPartida.id).toBe(33);
  });

  it("answers 404 for another student's attempt", async () => {
    prismaMock.tentativaConjunto.findUnique.mockResolvedValue({ ...tentativa, usuarioId: 11 });
    const res = mockRes();
    await executar(aplicarTesteNivel, studentReq({ body: { tentativaId: 5 } }), res);
    expect(res.status).toHaveBeenCalledWith(404);
    expect(prismaMock.perfilAprendiz.update).not.toHaveBeenCalled();
  });

  it('answers 404 for an attempt that is not a placement test', async () => {
    prismaMock.tentativaConjunto.findUnique.mockResolvedValue({ ...tentativa, conjunto: { tipo: 'simulado' } });
    const res = mockRes();
    await executar(aplicarTesteNivel, studentReq({ body: { tentativaId: 5 } }), res);
    expect(res.status).toHaveBeenCalledWith(404);
  });

  it('answers 409 when the recommended module does not exist', async () => {
    prismaMock.tentativaConjunto.findUnique.mockResolvedValue({ ...tentativa, resultado: { moduloId: null } });
    const res = mockRes();
    await executar(aplicarTesteNivel, studentReq({ body: { tentativaId: 5 } }), res);
    expect(res.status).toHaveBeenCalledWith(409);
  });

  it('goes back to the start with reiniciar', async () => {
    prismaMock.perfilAprendiz.update.mockResolvedValue({ pontoPartida: null });
    const res = mockRes();
    await executar(aplicarTesteNivel, studentReq({ body: { reiniciar: true } }), res);
    expect(prismaMock.perfilAprendiz.update).toHaveBeenCalledWith(expect.objectContaining({ data: { pontoPartidaModuloId: null } }));
    expect((res.json as any).mock.calls[0][0]).toEqual({ pontoPartida: null });
  });

  it('answers 400 for an empty body', async () => {
    const res = mockRes();
    await executar(aplicarTesteNivel, studentReq({ body: {} }), res);
    expect(res.status).toHaveBeenCalledWith(400);
  });
});
