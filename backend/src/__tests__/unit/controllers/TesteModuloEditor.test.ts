import { describe, it, expect, vi, beforeEach } from 'vitest';

const prismaMock = vi.hoisted(() => {
  const m = {
    modulo: { findUnique: vi.fn(), findUniqueOrThrow: vi.fn() },
    itemTeste: { deleteMany: vi.fn(), update: vi.fn(), create: vi.fn() },
    tentativaTeste: { count: vi.fn() },
    $transaction: vi.fn(),
  };
  return m;
});

vi.mock('../../../database/client.js', () => ({ prisma: prismaMock }));

import { problemasDoTeste } from '../../../domain/testeModulo.js';
import { salvarTesteModulo } from '../../../http/controllers/ConteudoController.js';
import { mockReq, mockRes } from '../../helpers/mockReqRes.js';

const HAB = ['gramatica_vocabulario', 'leitura', 'escrita'];
const item = (forma: number, i: number, id?: number) => ({
  ...(id ? { id } : {}),
  forma,
  habilidade: HAB[i % 3],
  tipo: 'mcq',
  enunciado: 'Escolha.',
  conteudo: { texto: `Frase ${forma}-${i}`, opcoes: ['a', 'b'] },
  gabarito: { correta: 0 },
  explicacao: 'Porque sim.',
});
const completo = () => [1, 2].flatMap((f) => Array.from({ length: 15 }, (_, i) => item(f, i)));

beforeEach(() => {
  vi.clearAllMocks();
  prismaMock.$transaction.mockImplementation((fn: (tx: unknown) => unknown) => fn(prismaMock));
  prismaMock.tentativaTeste.count.mockResolvedValue(0);
  prismaMock.modulo.findUniqueOrThrow.mockResolvedValue({ id: 21, slug: 'a1-m11', titulo: 'M', status: 'rascunho', itensTeste: [] });
});

describe('problemasDoTeste', () => {
  it('accepts 2 forms of 15 items covering every skill', () => {
    expect(problemasDoTeste(completo())).toEqual([]);
  });

  it('lists what is missing', () => {
    expect(problemasDoTeste([])).toEqual([expect.stringMatching(/pelo menos 2 formas/)]);
    const curto = [...completo().filter((i) => i.forma === 1), item(2, 0)];
    const p = problemasDoTeste(curto);
    expect(p.join(' ')).toMatch(/Forma 2: 1 itens/);
    expect(p.join(' ')).toMatch(/Forma 2: falta leitura, escrita/);
  });
});

describe('salvarTesteModulo', () => {
  it('saves an incomplete test of a draft module, numbering items per form', async () => {
    prismaMock.modulo.findUnique.mockResolvedValue({ id: 21, status: 'rascunho', itensTeste: [{ id: 7 }] });
    const res = mockRes();
    await salvarTesteModulo(mockReq({ params: { id: '21' } as any, body: { itens: [item(1, 0, 7), item(1, 1), item(2, 0)] } }), res);
    expect(res.status).not.toHaveBeenCalled();
    expect(prismaMock.itemTeste.deleteMany).toHaveBeenCalledWith({ where: { moduloId: 21, id: { notIn: [7] } } });
    expect(prismaMock.itemTeste.update.mock.calls[0][0]).toMatchObject({ where: { id: 7 }, data: { forma: 1, ordem: 1 } });
    expect(prismaMock.itemTeste.create.mock.calls.map((c: any) => [c[0].data.forma, c[0].data.ordem])).toEqual([[1, 2], [2, 1]]);
    expect((res.json as any).mock.calls[0][0].problemas.length).toBeGreaterThan(0);
  });

  it('keeps a published module test complete', async () => {
    prismaMock.modulo.findUnique.mockResolvedValue({ id: 21, status: 'publicado', itensTeste: [] });
    const res = mockRes();
    await salvarTesteModulo(mockReq({ params: { id: '21' } as any, body: { itens: [item(1, 0)] } }), res);
    expect(res.status).toHaveBeenCalledWith(409);
    expect(prismaMock.itemTeste.deleteMany).not.toHaveBeenCalled();
  });

  it('saves a complete test of a published module', async () => {
    prismaMock.modulo.findUnique.mockResolvedValue({ id: 21, status: 'publicado', itensTeste: [] });
    const res = mockRes();
    await salvarTesteModulo(mockReq({ params: { id: '21' } as any, body: { itens: completo() } }), res);
    expect(res.status).not.toHaveBeenCalled();
    expect(prismaMock.itemTeste.create).toHaveBeenCalledTimes(30);
  });

  it('refuses items from another module, repeated ids and dictation', async () => {
    prismaMock.modulo.findUnique.mockResolvedValue({ id: 21, status: 'rascunho', itensTeste: [{ id: 7 }] });
    const r1 = mockRes();
    await salvarTesteModulo(mockReq({ params: { id: '21' } as any, body: { itens: [item(1, 0, 99)] } }), r1);
    expect(r1.status).toHaveBeenCalledWith(400);
    const r2 = mockRes();
    await salvarTesteModulo(mockReq({ params: { id: '21' } as any, body: { itens: [item(1, 0, 7), item(1, 1, 7)] } }), r2);
    expect(r2.status).toHaveBeenCalledWith(400);
    const ditado = { forma: 1, habilidade: 'escrita', tipo: 'dictation', enunciado: 'Ouça.', conteudo: { frase: 'I like tea' }, gabarito: { aceitas: ['I like tea'] }, explicacao: 'x' };
    const r3 = mockRes();
    await salvarTesteModulo(mockReq({ params: { id: '21' } as any, body: { itens: [ditado] } }), r3);
    expect(r3.status).toHaveBeenCalledWith(400);
  });

  it('answers 404 for a missing module', async () => {
    prismaMock.modulo.findUnique.mockResolvedValue(null);
    const res = mockRes();
    await salvarTesteModulo(mockReq({ params: { id: '21' } as any, body: { itens: [] } }), res);
    expect(res.status).toHaveBeenCalledWith(404);
  });
});
