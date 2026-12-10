import { describe, it, expect, vi, beforeEach } from 'vitest';

const prismaMock = vi.hoisted(() => ({
  nivel: { findUnique: vi.fn(), findFirst: vi.fn(), create: vi.fn(), update: vi.fn(), delete: vi.fn() },
  modulo: { findUnique: vi.fn(), findFirst: vi.fn(), count: vi.fn(), create: vi.fn(), update: vi.fn(), delete: vi.fn() },
  licao: { findUnique: vi.fn(), findFirst: vi.fn(), count: vi.fn(), create: vi.fn(), delete: vi.fn(), update: vi.fn() },
  progressoLicao: { count: vi.fn() },
  notaLicao: { count: vi.fn() },
  revisaoItem: { count: vi.fn() },
  tentativaTeste: { count: vi.fn() },
}));

vi.mock('../../../database/client.js', () => ({ prisma: prismaMock }));

import {
  criarLicao,
  criarModulo,
  criarNivel,
  excluirNivel,
  editarModulo,
  excluirLicao,
  excluirModulo,
} from '../../../http/controllers/ConteudoEdicaoController.js';
import { alterarStatusLicao, alterarStatusModulo } from '../../../http/controllers/ConteudoController.js';
import { executar, mockReq, mockRes } from '../../helpers/mockReqRes.js';

const dadosModulo = {
  titulo: 'Hobbies',
  tema: 'Tempo livre',
  descricao: 'D',
  canDos: ['Falar de hobbies'],
  gramatica: 'G',
  vocabulario: 'V',
  funcao: 'F',
};
const linhaModulo = (extra: object = {}) => ({
  id: 21,
  nivelId: 1,
  slug: 'a1-m11',
  ordem: 11,
  ...dadosModulo,
  pronuncia: null,
  status: 'rascunho',
  ...extra,
});
const semUso = () => {
  prismaMock.progressoLicao.count.mockResolvedValue(0);
  prismaMock.notaLicao.count.mockResolvedValue(0);
  prismaMock.revisaoItem.count.mockResolvedValue(0);
  prismaMock.tentativaTeste.count.mockResolvedValue(0);
};

beforeEach(() => {
  vi.clearAllMocks();
  semUso();
});

describe('módulos', () => {
  it('creates a draft module at the end of the level with the next free slug', async () => {
    prismaMock.nivel.findUnique.mockResolvedValue({ id: 1, codigo: 'A1' });
    prismaMock.modulo.findFirst.mockResolvedValue({ ordem: 10 });
    // a1-m11 já existe (importado de arquivo): usa a1-m12
    prismaMock.modulo.count.mockImplementation(({ where }: any) => Promise.resolve(where.slug === 'a1-m11' ? 1 : 0));
    prismaMock.modulo.create.mockImplementation(({ data }: any) => Promise.resolve({ id: 21, ...data }));
    const res = mockRes();
    await executar(criarModulo, mockReq({ body: { ...dadosModulo, nivelId: 1 } }), res);
    expect(res.status).toHaveBeenCalledWith(201);
    expect(prismaMock.modulo.create.mock.calls[0][0].data).toMatchObject({ ordem: 11, slug: 'a1-m12', status: 'rascunho', nivelId: 1 });
  });

  it('validates the module fields', async () => {
    const res = mockRes();
    await executar(criarModulo, mockReq({ body: { ...dadosModulo, canDos: [], nivelId: 1 } }), res);
    expect(res.status).toHaveBeenCalledWith(400);
  });

  it('edits the module data without touching status or order', async () => {
    prismaMock.modulo.findUnique.mockResolvedValue({ id: 21 });
    prismaMock.modulo.update.mockResolvedValue(linhaModulo({ titulo: 'Novo' }));
    const res = mockRes();
    await executar(editarModulo, mockReq({ params: { id: '21' } as any, body: { ...dadosModulo, titulo: 'Novo' } }), res);
    const data = prismaMock.modulo.update.mock.calls[0][0].data;
    expect(data).toMatchObject({ titulo: 'Novo' });
    expect(data).not.toHaveProperty('status');
    expect(data).not.toHaveProperty('ordem');
  });

  it('deletes an unpublished module nobody studied', async () => {
    prismaMock.modulo.findUnique.mockResolvedValue({ ...linhaModulo(), licoes: [{ id: 5 }] });
    const res = mockRes();
    await executar(excluirModulo, mockReq({ params: { id: '21' } as any }), res);
    expect(prismaMock.modulo.delete).toHaveBeenCalledWith({ where: { id: 21 } });
    expect(res.status).toHaveBeenCalledWith(204);
  });

  it('refuses to delete a published module or one with student history', async () => {
    prismaMock.modulo.findUnique.mockResolvedValue({ ...linhaModulo({ status: 'publicado' }), licoes: [] });
    const res = mockRes();
    await executar(excluirModulo, mockReq({ params: { id: '21' } as any }), res);
    expect(res.status).toHaveBeenCalledWith(409);

    prismaMock.modulo.findUnique.mockResolvedValue({ ...linhaModulo(), licoes: [{ id: 5 }] });
    prismaMock.tentativaTeste.count.mockResolvedValue(1);
    const res2 = mockRes();
    await executar(excluirModulo, mockReq({ params: { id: '21' } as any }), res2);
    expect(res2.status).toHaveBeenCalledWith(409);
    expect(prismaMock.modulo.delete).not.toHaveBeenCalled();
  });
});

describe('lições', () => {
  it('creates a draft lesson at the end of the module', async () => {
    prismaMock.modulo.findUnique.mockResolvedValue({ id: 21, slug: 'a1-m11' });
    prismaMock.licao.findFirst.mockResolvedValue({ ordem: 2 });
    prismaMock.licao.count.mockResolvedValue(0);
    prismaMock.licao.create.mockImplementation(({ data }: any) => Promise.resolve({ id: 99, ...data }));
    const res = mockRes();
    await executar(criarLicao, mockReq({ params: { id: '21' } as any, body: { titulo: 'T', objetivo: 'O', minutosEstimados: 15 } }), res);
    expect(res.status).toHaveBeenCalledWith(201);
    expect(prismaMock.licao.create.mock.calls[0][0].data).toMatchObject({ ordem: 3, slug: 'a1-m11-l3', status: 'rascunho', moduloId: 21 });
  });

  it('refuses to delete a lesson with student notes', async () => {
    prismaMock.licao.findUnique.mockResolvedValue({ id: 5, status: 'revisao' });
    prismaMock.notaLicao.count.mockResolvedValue(2);
    const res = mockRes();
    await executar(excluirLicao, mockReq({ params: { id: '5' } as any }), res);
    expect(res.status).toHaveBeenCalledWith(409);
    expect(prismaMock.licao.delete).not.toHaveBeenCalled();
  });

  it('deletes an unused draft lesson', async () => {
    prismaMock.licao.findUnique.mockResolvedValue({ id: 5, status: 'rascunho' });
    const res = mockRes();
    await executar(excluirLicao, mockReq({ params: { id: '5' } as any }), res);
    expect(prismaMock.licao.delete).toHaveBeenCalledWith({ where: { id: 5 } });
  });
});

describe('publishing guards', () => {
  it('does not publish a lesson without a mini-quiz', async () => {
    prismaMock.licao.findUnique.mockResolvedValue({ id: 5, _count: { exercicios: 0 } });
    const res = mockRes();
    await alterarStatusLicao(mockReq({ params: { id: '5' } as any, body: { status: 'publicado' } }), res);
    expect(res.status).toHaveBeenCalledWith(409);
    expect(prismaMock.licao.update).not.toHaveBeenCalled();
  });

  it('does not publish a module without a test, or with lessons lacking a quiz', async () => {
    prismaMock.modulo.findUnique.mockResolvedValue({ id: 21, itensTeste: [{ forma: 1, habilidade: 'leitura' }], licoes: [] });
    const res = mockRes();
    await alterarStatusModulo(mockReq({ params: { id: '21' } as any, body: { status: 'publicado' } }), res);
    expect(res.status).toHaveBeenCalledWith(409);

    prismaMock.modulo.findUnique.mockResolvedValue({
      id: 21,
      itensTeste: [1, 2].flatMap((forma) => Array.from({ length: 15 }, (_, i) => ({ forma, habilidade: ['gramatica_vocabulario', 'leitura', 'escrita'][i % 3] }))),
      licoes: [{ titulo: 'Vazia', _count: { exercicios: 0 } }],
    });
    const res2 = mockRes();
    await alterarStatusModulo(mockReq({ params: { id: '21' } as any, body: { status: 'publicado', incluirLicoes: true } }), res2);
    expect(res2.status).toHaveBeenCalledWith(409);
    expect((res2.json as any).mock.calls[0][0].error).toMatch(/Vazia/);
    expect(prismaMock.modulo.update).not.toHaveBeenCalled();
  });
});

describe('níveis (seções da trilha)', () => {
  beforeEach(() => vi.clearAllMocks());

  it('cria um nível no fim da trilha, com o código em maiúsculas', async () => {
    prismaMock.nivel.findUnique.mockResolvedValue(null);
    prismaMock.nivel.findFirst.mockResolvedValue({ ordem: 2 });
    prismaMock.nivel.create.mockImplementation(async ({ data }: any) => ({ id: 3, ...data }));
    const res = mockRes();
    await executar(criarNivel, mockReq({ body: { codigo: 'a3', nome: 'Intermediário' } }), res);
    expect(res.status).toHaveBeenCalledWith(201);
    expect(prismaMock.nivel.create).toHaveBeenCalledWith({
      data: { codigo: 'A3', nome: 'Intermediário', descricao: null, ordem: 3 },
    });
  });

  it('recusa código repetido (409) e código inválido (400)', async () => {
    prismaMock.nivel.findUnique.mockResolvedValue({ id: 1 });
    const repetido = mockRes();
    await executar(criarNivel, mockReq({ body: { codigo: 'A1', nome: 'X' } }), repetido);
    expect(repetido.status).toHaveBeenCalledWith(409);
    const invalido = mockRes();
    await executar(criarNivel, mockReq({ body: { codigo: 'A 3', nome: 'X' } }), invalido);
    expect(invalido.status).toHaveBeenCalledWith(400);
    expect(prismaMock.nivel.create).not.toHaveBeenCalled();
  });

  it('só exclui nível vazio', async () => {
    prismaMock.nivel.findUnique.mockResolvedValue({ id: 3, _count: { modulos: 2, certificados: 0 } });
    const cheio = mockRes();
    await executar(excluirNivel, mockReq({ params: { id: '3' } as any }), cheio);
    expect(cheio.status).toHaveBeenCalledWith(409);
    prismaMock.nivel.findUnique.mockResolvedValue({ id: 3, _count: { modulos: 0, certificados: 0 } });
    const vazio = mockRes();
    await executar(excluirNivel, mockReq({ params: { id: '3' } as any }), vazio);
    expect(vazio.status).toHaveBeenCalledWith(204);
    expect(prismaMock.nivel.delete).toHaveBeenCalledWith({ where: { id: 3 } });
  });
});
