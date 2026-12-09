import { describe, it, expect, vi, beforeEach } from 'vitest';

const prismaMock = vi.hoisted(() => {
  const m = {
    conjunto: { findFirst: vi.fn(), findMany: vi.fn() },
    itemConjunto: { findUnique: vi.fn(), findMany: vi.fn() },
    tentativaConjunto: { findMany: vi.fn(), findFirst: vi.fn(), findUnique: vi.fn(), create: vi.fn(), count: vi.fn(), updateMany: vi.fn() },
    perfilAprendiz: { createMany: vi.fn(), findUniqueOrThrow: vi.fn(), update: vi.fn() },
    $queryRaw: vi.fn(),
    $transaction: vi.fn(),
  };
  m.$transaction.mockImplementation((fn: (tx: unknown) => unknown) => fn(m));
  return m;
});

vi.mock('../../../database/client.js', () => ({ prisma: prismaMock }));

import { XP } from '../../../domain/progresso.js';
import { concluirPratica, getPratica, listarPraticas, verificarItemPratica } from '../../../http/controllers/PraticaController.js';
import {
  finalizarSimulado,
  getTentativaSimulado,
  iniciarSimulado,
  TOLERANCIA_PRAZO_MS,
} from '../../../http/controllers/SimuladoController.js';
import { executar, mockRes, studentReq } from '../../helpers/mockReqRes.js';

const item = (id: number, secao = 'pratica') => ({
  id,
  ordem: id,
  secao,
  tipo: 'mcq',
  enunciado: 'Escolha.',
  conteudo: { texto: `frase ${id}`, opcoes: ['certa', 'errada'] },
  gabarito: { correta: 0 },
  explicacao: 'Explicação',
});
const corpo = (res: any) => res.json.mock.calls[0][0];

beforeEach(() => {
  vi.clearAllMocks();
  prismaMock.$transaction.mockImplementation((fn: (tx: unknown) => unknown) => fn(prismaMock));
  prismaMock.perfilAprendiz.findUniqueOrThrow.mockResolvedValue({ ofensivaAtual: 0, ofensivaMaxima: 0, ultimoEstudoEm: null, xpDoDia: 0, onboardingEm: null });
  prismaMock.perfilAprendiz.update.mockResolvedValue({});
});

// ─── Prática livre ──────────────────────────────────────────────────────────

describe('PraticaController', () => {
  const pratica = { id: 3, titulo: 'Verbo be', descricao: 'D', nivelCodigo: 'A1', habilidade: 'gramatica', minutos: 5, itens: [1, 2, 3, 4, 5].map((i) => item(i)) };

  it('lists published activities with the best result', async () => {
    prismaMock.conjunto.findMany.mockResolvedValue([{ ...pratica, slug: 'p', _count: { itens: 5 } }, { ...pratica, id: 4, slug: 'q', _count: { itens: 5 } }]);
    prismaMock.tentativaConjunto.findMany.mockResolvedValue([{ conjuntoId: 3, percentual: 60 }, { conjuntoId: 3, percentual: 80 }]);
    const res = mockRes();
    await executar(listarPraticas, studentReq(), res);
    expect(prismaMock.conjunto.findMany.mock.calls[0][0].where).toEqual({ tipo: 'pratica', status: 'publicado' });
    expect(corpo(res).map((c: any) => [c.id, c.melhorPercentual, c.concluida])).toEqual([[3, 80, true], [4, null, false]]);
  });

  it('serves the items without answer keys', async () => {
    prismaMock.conjunto.findFirst.mockResolvedValue(pratica);
    const res = mockRes();
    await executar(getPratica, studentReq({ params: { id: '3' } as any }), res);
    expect(JSON.stringify(corpo(res))).not.toMatch(/gabarito|Explicação/);
  });

  it('answers 404 for an unpublished activity', async () => {
    prismaMock.conjunto.findFirst.mockResolvedValue(null);
    const res = mockRes();
    await executar(getPratica, studentReq({ params: { id: '3' } as any }), res);
    expect(res.status).toHaveBeenCalledWith(404);
  });

  it('checks one item and counts the study day without XP', async () => {
    prismaMock.itemConjunto.findUnique.mockResolvedValue({ ...item(1), conjunto: { tipo: 'pratica', status: 'publicado' } });
    const res = mockRes();
    await executar(verificarItemPratica, studentReq({ params: { id: '1' } as any, body: { resposta: 1 } }), res);
    expect(corpo(res)).toMatchObject({ correto: false, respostaEsperada: 'certa', explicacao: 'Explicação' });
    expect(prismaMock.perfilAprendiz.update.mock.calls[0][0].data.xp).toEqual({ increment: 0 });
  });

  it('does not check items of a mock exam or placement test', async () => {
    prismaMock.itemConjunto.findUnique.mockResolvedValue({ ...item(1), conjunto: { tipo: 'simulado', status: 'publicado' } });
    const res = mockRes();
    await executar(verificarItemPratica, studentReq({ params: { id: '1' } as any, body: { resposta: 0 } }), res);
    expect(res.status).toHaveBeenCalledWith(404);
  });

  it('gives XP the first time the student reaches 80%', async () => {
    prismaMock.conjunto.findFirst.mockResolvedValue(pratica);
    prismaMock.tentativaConjunto.count.mockResolvedValue(0);
    const res = mockRes();
    await executar(concluirPratica, studentReq({ params: { id: '3' } as any, body: { respostas: { 1: 0, 2: 0, 3: 0, 4: 0, 5: 1 } } }), res);
    expect(corpo(res)).toMatchObject({ percentual: 80, concluida: true, xpGanho: XP.praticaConcluida });
    expect(prismaMock.tentativaConjunto.create.mock.calls[0][0].data).toMatchObject({ usuarioId: 10, conjuntoId: 3, percentual: 80 });
  });

  it('leaves a skipped dictation out of the score', async () => {
    const ditado = { ...item(6), tipo: 'dictation', conteudo: { frase: 'I like tea' }, gabarito: { aceitas: ['I like tea'] } };
    prismaMock.conjunto.findFirst.mockResolvedValue({ ...pratica, itens: [...pratica.itens, ditado] });
    prismaMock.tentativaConjunto.count.mockResolvedValue(0);
    const res = mockRes();
    await executar(concluirPratica, studentReq({ params: { id: '3' } as any, body: { respostas: { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 } } }), res);
    expect(corpo(res)).toMatchObject({ percentual: 100, concluida: true });
    expect(corpo(res).resultados).toHaveLength(5);
  });

  it('gives no XP when it was already completed, or below 80%', async () => {
    prismaMock.conjunto.findFirst.mockResolvedValue(pratica);
    prismaMock.tentativaConjunto.count.mockResolvedValue(1);
    const res = mockRes();
    await executar(concluirPratica, studentReq({ params: { id: '3' } as any, body: { respostas: { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 } } }), res);
    expect(corpo(res).xpGanho).toBe(0);
    prismaMock.tentativaConjunto.count.mockResolvedValue(0);
    const res2 = mockRes();
    await executar(concluirPratica, studentReq({ params: { id: '3' } as any, body: { respostas: { 1: 0 } } }), res2);
    expect(corpo(res2)).toMatchObject({ percentual: 20, concluida: false, xpGanho: 0 });
  });
});

// ─── Simulados ──────────────────────────────────────────────────────────────

describe('SimuladoController', () => {
  const agora = Date.now();
  const simulado = {
    id: 9,
    titulo: 'Simulado A1',
    tempoLimiteMin: 30,
    minutos: 30,
    secoes: [{ chave: 'leitura', titulo: 'Leitura' }, { chave: 'escrita', titulo: 'Escrita' }],
    itens: [item(1, 'leitura'), item(2, 'leitura'), item(3, 'escrita'), item(4, 'escrita')],
  };
  const tentativa = (extra: object = {}) => ({
    id: 50,
    usuarioId: 10,
    conjuntoId: 9,
    itemIds: [1, 2, 3, 4],
    respostas: null,
    prazoEm: new Date(agora + 10 * 60_000),
    finalizadaEm: null,
    conjunto: { id: 9, tipo: 'simulado', titulo: 'Simulado A1', secoes: simulado.secoes },
    ...extra,
  });

  beforeEach(() => {
    prismaMock.itemConjunto.findMany.mockResolvedValue(simulado.itens);
    prismaMock.tentativaConjunto.updateMany.mockResolvedValue({ count: 1 });
  });

  it('starts an attempt with a deadline and no answer keys', async () => {
    prismaMock.conjunto.findFirst.mockResolvedValue(simulado);
    prismaMock.tentativaConjunto.findFirst.mockResolvedValue(null);
    prismaMock.tentativaConjunto.create.mockImplementation(({ data }: any) => Promise.resolve({ id: 50, ...data }));
    const res = mockRes();
    await executar(iniciarSimulado, studentReq({ params: { id: '9' } as any }), res);
    expect(res.status).toHaveBeenCalledWith(201);
    const dados = prismaMock.tentativaConjunto.create.mock.calls[0][0].data;
    expect(dados.prazoEm.getTime() - dados.iniciadaEm.getTime()).toBe(30 * 60_000);
    expect(JSON.stringify(corpo(res))).not.toMatch(/gabarito|Explicação/);
  });

  it('resumes an open attempt inside the deadline', async () => {
    prismaMock.conjunto.findFirst.mockResolvedValue(simulado);
    prismaMock.tentativaConjunto.findFirst.mockResolvedValue(tentativa());
    const res = mockRes();
    await executar(iniciarSimulado, studentReq({ params: { id: '9' } as any }), res);
    expect(res.status).not.toHaveBeenCalledWith(201);
    expect(corpo(res).tentativaId).toBe(50);
    expect(prismaMock.tentativaConjunto.create).not.toHaveBeenCalled();
  });

  it('closes an expired open attempt and starts a new one', async () => {
    prismaMock.conjunto.findFirst.mockResolvedValue(simulado);
    prismaMock.tentativaConjunto.findFirst.mockResolvedValue(tentativa({ prazoEm: new Date(agora - TOLERANCIA_PRAZO_MS - 1000) }));
    prismaMock.tentativaConjunto.create.mockImplementation(({ data }: any) => Promise.resolve({ id: 51, ...data }));
    const res = mockRes();
    await executar(iniciarSimulado, studentReq({ params: { id: '9' } as any }), res);
    expect(prismaMock.tentativaConjunto.updateMany.mock.calls[0][0].data).toMatchObject({ noTempo: false });
    expect(res.status).toHaveBeenCalledWith(201);
  });

  it('grades by section, returns the full review and gives XP once', async () => {
    prismaMock.tentativaConjunto.findUnique.mockResolvedValue(tentativa());
    prismaMock.tentativaConjunto.count.mockResolvedValue(0);
    const res = mockRes();
    await executar(finalizarSimulado, studentReq({ params: { id: '50' } as any, body: { respostas: { 1: 0, 2: 0, 3: 0, 4: 0 } } }), res);
    const r = corpo(res);
    expect(r).toMatchObject({ percentual: 100, noTempo: true, xpGanho: XP.simuladoConcluido, porSecao: { leitura: 100, escrita: 100 } });
    expect(r.resultados[0]).toMatchObject({ itemId: 1, respostaEsperada: 'certa', explicacao: 'Explicação' });
    expect(r.secoes.map((s: any) => s.titulo)).toEqual(['Leitura', 'Escrita']);
  });

  it('marks a late delivery and gives no XP', async () => {
    prismaMock.tentativaConjunto.findUnique.mockResolvedValue(tentativa({ prazoEm: new Date(agora - TOLERANCIA_PRAZO_MS - 1000) }));
    prismaMock.tentativaConjunto.count.mockResolvedValue(0);
    const res = mockRes();
    await executar(finalizarSimulado, studentReq({ params: { id: '50' } as any, body: { respostas: { 1: 0, 2: 0, 3: 0, 4: 0 } } }), res);
    expect(corpo(res)).toMatchObject({ noTempo: false, xpGanho: 0 });
  });

  it("answers 404 for another student's attempt and 409 for a finished one", async () => {
    prismaMock.tentativaConjunto.findUnique.mockResolvedValue(tentativa({ usuarioId: 11 }));
    const res = mockRes();
    await executar(finalizarSimulado, studentReq({ params: { id: '50' } as any, body: { respostas: {} } }), res);
    expect(res.status).toHaveBeenCalledWith(404);
    prismaMock.tentativaConjunto.findUnique.mockResolvedValue(tentativa({ finalizadaEm: new Date() }));
    const res2 = mockRes();
    await executar(finalizarSimulado, studentReq({ params: { id: '50' } as any, body: { respostas: {} } }), res2);
    expect(res2.status).toHaveBeenCalledWith(409);
  });

  it('answers 409 when two requests finish the same attempt', async () => {
    prismaMock.tentativaConjunto.findUnique.mockResolvedValue(tentativa());
    prismaMock.tentativaConjunto.updateMany.mockResolvedValue({ count: 0 });
    const res = mockRes();
    await executar(finalizarSimulado, studentReq({ params: { id: '50' } as any, body: { respostas: {} } }), res);
    expect(res.status).toHaveBeenCalledWith(409);
  });

  it('reviews a finished attempt from the saved answers', async () => {
    prismaMock.tentativaConjunto.findUnique.mockResolvedValue(tentativa({ finalizadaEm: new Date(), noTempo: true, respostas: { 1: 0, 2: 1 } }));
    const res = mockRes();
    await executar(getTentativaSimulado, studentReq({ params: { id: '50' } as any }), res);
    expect(corpo(res)).toMatchObject({ percentual: 25, porSecao: { leitura: 50, escrita: 0 } });
  });
});
