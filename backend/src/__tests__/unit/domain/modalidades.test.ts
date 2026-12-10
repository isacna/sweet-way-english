import { describe, it, expect } from 'vitest';
import path from 'path';
import { blocoDominado, calcularNivelamento, nivelDoModulo } from '../../../domain/nivelamento.js';
import { calcularTrilha } from '../../../domain/desbloqueio.js';
import { conjuntoSchema, lerConjuntos, DIRETORIO_MODALIDADES } from '../../../domain/conteudo/modalidades.js';
import { lerModulos } from '../../../domain/conteudo/arquivos.js';

const bloco = (chave: string, pontuacao: number, total = 3) => ({ chave, pontuacao, total });

describe('calcularNivelamento', () => {
  it('starts at the first block the student did not master', () => {
    const r = calcularNivelamento([bloco('a1-m01', 3), bloco('a1-m03', 2), bloco('a1-m05', 1), bloco('a1-m07', 3)]);
    expect(r).toEqual({ pontoPartida: 'a1-m05', nivel: 'A1', blocosDominados: 2, totalBlocos: 4, todosDominados: false });
  });

  it('starts at the beginning when the first block is weak', () => {
    expect(calcularNivelamento([bloco('a1-m01', 1), bloco('a1-m03', 3)]).pontoPartida).toBe('a1-m01');
  });

  it('starts at the last block when every block is mastered', () => {
    const r = calcularNivelamento([bloco('a1-m01', 3), bloco('a2-m09', 2)]);
    expect(r).toMatchObject({ pontoPartida: 'a2-m09', nivel: 'A2', todosDominados: true, blocosDominados: 2 });
  });

  it('counts partial credit and needs 2 of 3', () => {
    expect(blocoDominado(bloco('x', 2))).toBe(true);
    expect(blocoDominado(bloco('x', 1.99))).toBe(false);
    expect(blocoDominado(bloco('x', 1.5 + 0.5))).toBe(true);
    // Bloco com 1 item: basta acertar ele
    expect(blocoDominado(bloco('x', 1, 1))).toBe(true);
  });

  it('rejects an empty test', () => {
    expect(() => calcularNivelamento([])).toThrow();
  });

  it('reads the level from the module slug', () => {
    expect(nivelDoModulo('a2-m03')).toBe('A2');
  });
});

describe('calcularTrilha with a starting point (teste de nível)', () => {
  const agora = new Date('2026-01-10T12:00:00Z');
  const modulos = [
    { id: 1, licoes: [{ id: 11 }, { id: 12 }] },
    { id: 2, licoes: [{ id: 21 }, { id: 22 }] },
    { id: 3, licoes: [{ id: 31 }, { id: 32 }] },
    { id: 4, licoes: [{ id: 41 }] },
  ];

  it('unlocks every module up to the starting point without passing them', () => {
    const t = calcularTrilha(modulos, new Set(), [], agora, 3);
    expect([1, 2, 3, 4].map((id) => t.get(id)!.desbloqueado)).toEqual([true, true, true, false]);
    expect([1, 2, 3].map((id) => t.get(id)!.aprovado)).toEqual([false, false, false]);
    expect([1, 2, 3, 4].map((id) => t.get(id)!.dispensado)).toEqual([true, true, false, false]);
  });

  it('opens every lesson of a skipped module, but keeps the starting module in order', () => {
    const t = calcularTrilha(modulos, new Set(), [], agora, 3);
    expect(t.get(1)!.licoes.get(12)!.desbloqueada).toBe(true);
    expect(t.get(3)!.licoes.get(31)!.desbloqueada).toBe(true);
    expect(t.get(3)!.licoes.get(32)!.desbloqueada).toBe(false);
  });

  it('still needs the starting module test to unlock the next one', () => {
    const aprovado = { moduloId: 3, aprovado: true, percentual: 90, finalizadaEm: new Date('2026-01-09') };
    expect(calcularTrilha(modulos, new Set(), [aprovado], agora, 3).get(4)!.desbloqueado).toBe(true);
  });

  it('lets the student test out of a skipped module', () => {
    const t = calcularTrilha(modulos, new Set(), [], agora, 3);
    expect(t.get(1)!.podeAdiantar).toBe(true);
  });

  it('a passed module is not "dispensado"', () => {
    const aprovado = { moduloId: 1, aprovado: true, percentual: 90, finalizadaEm: new Date('2026-01-09') };
    expect(calcularTrilha(modulos, new Set(), [aprovado], agora, 3).get(1)!.dispensado).toBe(false);
  });

  it('ignores a starting point that is not in the published trail', () => {
    const t = calcularTrilha(modulos, new Set(), [], agora, 99);
    expect(t.get(2)!.desbloqueado).toBe(false);
    expect(t.get(1)!.dispensado).toBe(false);
  });
});

describe('conjuntoSchema', () => {
  const mcq = (texto: string) => ({
    tipo: 'mcq',
    enunciado: 'Escolha.',
    conteudo: { texto, opcoes: ['a', 'b'] },
    gabarito: { correta: 0 },
    explicacao: 'Porque sim.',
  });
  const dictation = {
    tipo: 'dictation',
    enunciado: 'Escreva o que ouvir.',
    conteudo: { frase: 'I like tea' },
    gabarito: { aceitas: ['I like tea'] },
    explicacao: 'I like tea.',
  };
  const nivelamento = (itensPorBloco = 3) => ({
    slug: 'nivelamento-x',
    tipo: 'nivelamento',
    titulo: 'Teste',
    descricao: 'Desc',
    minutos: 10,
    secoes: ['a1-m01', 'a1-m03'].map((chave) => ({
      chave,
      titulo: chave,
      itens: Array.from({ length: itensPorBloco }, (_, i) => mcq(`${chave} ${i}`)),
    })),
  });
  const erros = (dado: unknown) => {
    const r = conjuntoSchema.safeParse(dado);
    return r.success ? [] : r.error.issues.map((i) => i.message);
  };

  it('accepts a valid placement test', () => {
    expect(erros(nivelamento())).toEqual([]);
  });

  it('requires 3 items per placement block and module slugs as keys', () => {
    expect(erros(nivelamento(2)).join()).toMatch(/precisa de 3/);
    const ruim = nivelamento();
    ruim.secoes[0].chave = 'bloco-1';
    expect(erros(ruim).join()).toMatch(/slug do módulo/);
  });

  it('refuses dictation outside free practice (the sentence goes to the browser)', () => {
    const c = nivelamento();
    (c.secoes[0].itens as unknown[])[0] = dictation;
    expect(erros(c).join()).toMatch(/dictation só pode/);
    const pratica = {
      slug: 'p', tipo: 'pratica', titulo: 'P', descricao: 'D', minutos: 5, nivel: 'A1', habilidade: 'escuta',
      secoes: [{ chave: 'pratica', titulo: 'Prática', itens: [dictation, mcq('a'), mcq('b')] }],
    };
    expect(erros(pratica)).toEqual([]);
  });

  it('requires level and skill on free practice and level + time on mock exams', () => {
    const pratica = { slug: 'p', tipo: 'pratica', titulo: 'P', descricao: 'D', minutos: 5, secoes: [{ chave: 's', titulo: 'S', itens: [mcq('a'), mcq('b'), mcq('c')] }] };
    expect(erros(pratica).join()).toMatch(/informe o nivel.*informe a habilidade/);
    const simulado = {
      slug: 's', tipo: 'simulado', titulo: 'S', descricao: 'D', minutos: 30, nivel: 'A1',
      secoes: [{ chave: 'leitura', titulo: 'Leitura', itens: Array.from({ length: 15 }, (_, i) => mcq(String(i))) }],
    };
    expect(erros(simulado).join()).toMatch(/tempoLimiteMin/);
    expect(erros({ ...simulado, tempoLimiteMin: 40, secoes: [{ ...simulado.secoes[0], chave: 'fala' }] }).join()).toMatch(/precisa ser uma de/);
  });
});

describe('content files in prisma/conteudo/modalidades', () => {
  it('are all valid and point to real modules', () => {
    const modulos = new Set(lerModulos(path.resolve('prisma/conteudo')).flatMap((a) => (a.modulo ? [a.modulo.slug] : [])));
    const arquivos = lerConjuntos(DIRETORIO_MODALIDADES, modulos);
    expect(arquivos.length).toBeGreaterThan(0);
    expect(arquivos.flatMap((a) => a.erros.map((e) => `${path.basename(a.arquivo)}: ${e}`))).toEqual([]);
  });

  it('never reuse a sentence from the module tests (they unlock the trail and the certificate)', () => {
    const norm = (s: unknown) => String(s ?? '').toLowerCase().replace(/[^a-z0-9 ]/g, '').replace(/\s+/g, ' ').trim();
    // Texto de apoio, frase de tradução/correção e respostas aceitas (ordenar palavras, tradução, correção)
    const frases = (i: { conteudo: unknown; gabarito: unknown }) => {
      const c = i.conteudo as { texto?: string; frase?: string };
      const g = i.gabarito as { aceitas?: string[] };
      return [c.texto, c.frase, ...(g.aceitas ?? [])].map(norm).filter((t) => t.split(' ').length >= 3);
    };
    const deTeste = new Set(lerModulos(path.resolve('prisma/conteudo')).flatMap((a) => (a.modulo?.teste.itens ?? []).flatMap(frases)));
    const repetidas = lerConjuntos(DIRETORIO_MODALIDADES)
      .flatMap((a) => a.conjunto?.secoes.flatMap((s) => s.itens) ?? [])
      .flatMap(frases)
      .filter((t) => deTeste.has(t));
    expect(repetidas).toEqual([]);
  });
});
