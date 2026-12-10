// Conteúdo das modalidades além da trilha (docs/plano-modalidades.md): teste de nível, prática livre e
// simulados. Arquivos-fonte em prisma/conteudo/modalidades/**/*.json, um conjunto por arquivo.
// Os itens usam o mesmo formato (itemSchema) e a mesma correção das lições, mas formam um banco próprio:
// nunca copie itens dos testes de módulo, que liberam a trilha e o certificado.
import fs from 'fs';
import path from 'path';
import { z } from 'zod';
import type { PrismaClient } from '../../database/generated/prisma/client.js';
import { DIRETORIO_CONTEUDO } from './arquivos.js';
import { HABILIDADES_TESTE, itemSchema } from './schema.js';

export const TIPOS_CONJUNTO = ['nivelamento', 'pratica', 'simulado'] as const;
export type TipoConjunto = (typeof TIPOS_CONJUNTO)[number];
export const HABILIDADES_PRATICA = ['gramatica', 'vocabulario', 'leitura', 'escrita', 'escuta'] as const;
export const NIVEIS_MODALIDADES = ['A1', 'A2'] as const;

/** Itens por bloco do teste de nível (um bloco por par de módulos). */
export const ITENS_POR_BLOCO_NIVELAMENTO = 3;
export const PRATICA_MIN_ITENS = 3;
export const PRATICA_MAX_ITENS = 12;
export const SIMULADO_MIN_ITENS = 15;

const texto = z.string().trim().min(1);
const SLUG_MODULO = /^a\d-m\d{2}$/;

const secaoSchema = z.object({
  chave: z.string().regex(/^[a-z0-9_-]+$/, 'chave da seção: só minúsculas, números, - e _'),
  titulo: texto,
  itens: z.array(itemSchema).min(1),
});

export const conjuntoSchema = z
  .object({
    slug: z.string().regex(/^[a-z0-9-]+$/, 'slug: só minúsculas, números e -'),
    tipo: z.enum(TIPOS_CONJUNTO),
    ordem: z.number().int().min(0).default(0),
    titulo: texto,
    descricao: texto,
    nivel: z.enum(NIVEIS_MODALIDADES).optional(),
    habilidade: z.enum(HABILIDADES_PRATICA).optional(),
    minutos: z.number().int().min(1).max(90),
    tempoLimiteMin: z.number().int().min(5).max(180).optional(),
    secoes: z.array(secaoSchema).min(1),
  })
  .superRefine((c, ctx) => {
    const erro = (message: string) => ctx.addIssue({ code: 'custom', message });
    const itens = c.secoes.flatMap((s) => s.itens);
    const chaves = c.secoes.map((s) => s.chave);
    if (new Set(chaves).size !== chaves.length) erro('chaves de seção repetidas');
    // A frase do ditado vai ao navegador: só serve onde mostrar a resposta não é problema
    if (c.tipo !== 'pratica' && itens.some((i) => i.tipo === 'dictation'))
      erro(`${c.tipo}: dictation só pode ser usado na prática livre`);

    switch (c.tipo) {
      case 'nivelamento':
        if (c.nivel || c.habilidade || c.tempoLimiteMin) erro('nivelamento: não usa nivel, habilidade nem tempoLimiteMin');
        if (c.secoes.length < 2) erro('nivelamento: precisa de pelo menos 2 blocos');
        for (const s of c.secoes) {
          if (!SLUG_MODULO.test(s.chave)) erro(`nivelamento: a chave do bloco "${s.chave}" precisa ser o slug do módulo de partida (ex.: a1-m01)`);
          if (s.itens.length !== ITENS_POR_BLOCO_NIVELAMENTO)
            erro(`nivelamento: o bloco ${s.chave} tem ${s.itens.length} itens (precisa de ${ITENS_POR_BLOCO_NIVELAMENTO})`);
        }
        break;
      case 'pratica':
        if (!c.nivel) erro('pratica: informe o nivel');
        if (!c.habilidade) erro('pratica: informe a habilidade');
        if (c.tempoLimiteMin) erro('pratica: não tem tempoLimiteMin');
        if (c.secoes.length !== 1) erro('pratica: use uma única seção');
        if (itens.length < PRATICA_MIN_ITENS || itens.length > PRATICA_MAX_ITENS)
          erro(`pratica: ${itens.length} itens (entre ${PRATICA_MIN_ITENS} e ${PRATICA_MAX_ITENS})`);
        break;
      case 'simulado':
        if (!c.nivel) erro('simulado: informe o nivel');
        if (!c.tempoLimiteMin) erro('simulado: informe tempoLimiteMin');
        if (c.habilidade) erro('simulado: não usa habilidade (as seções são as habilidades)');
        for (const s of c.secoes)
          if (!(HABILIDADES_TESTE as readonly string[]).includes(s.chave))
            erro(`simulado: a seção "${s.chave}" precisa ser uma de ${HABILIDADES_TESTE.join(', ')}`);
        if (itens.length < SIMULADO_MIN_ITENS) erro(`simulado: ${itens.length} itens (mínimo ${SIMULADO_MIN_ITENS})`);
        break;
    }
  });

export type ConjuntoConteudo = z.infer<typeof conjuntoSchema>;

export const DIRETORIO_MODALIDADES = path.join(DIRETORIO_CONTEUDO, 'modalidades');

export interface ArquivoConjunto {
  arquivo: string;
  conjunto?: ConjuntoConteudo;
  erros: string[];
}

function listarJson(dir: string): string[] {
  if (!fs.existsSync(dir)) return [];
  return fs
    .readdirSync(dir, { withFileTypes: true })
    .flatMap((e) => (e.isDirectory() ? listarJson(path.join(dir, e.name)) : e.name.endsWith('.json') ? [path.join(dir, e.name)] : []))
    .sort();
}

/**
 * Lê e valida todos os conjuntos. `modulosExistentes` (slugs dos arquivos da trilha) confere as chaves dos
 * blocos do teste de nível.
 */
export function lerConjuntos(dir = DIRETORIO_MODALIDADES, modulosExistentes?: Set<string>): ArquivoConjunto[] {
  // redacoes.json (propostas de redação) tem formato próprio: domain/conteudo/redacoes.ts
  const arquivos = listarJson(dir).filter((a) => path.resolve(a) !== path.resolve(dir, 'redacoes.json'));
  const resultado = arquivos.map((arquivo): ArquivoConjunto => {
    let json: unknown;
    try {
      json = JSON.parse(fs.readFileSync(arquivo, 'utf-8'));
    } catch (e) {
      return { arquivo, erros: [`JSON inválido: ${(e as Error).message}`] };
    }
    const parsed = conjuntoSchema.safeParse(json);
    if (!parsed.success)
      return { arquivo, erros: parsed.error.issues.map((i) => `${i.path.length ? i.path.join('.') + ': ' : ''}${i.message}`) };
    const erros: string[] = [];
    if (parsed.data.tipo === 'nivelamento' && modulosExistentes)
      for (const s of parsed.data.secoes)
        if (!modulosExistentes.has(s.chave)) erros.push(`nivelamento: o módulo ${s.chave} não existe no conteúdo da trilha`);
    return { arquivo, conjunto: parsed.data, erros };
  });
  const vistos = new Map<string, string>();
  for (const r of resultado) {
    if (!r.conjunto) continue;
    const anterior = vistos.get(r.conjunto.slug);
    if (anterior) r.erros.push(`slug ${r.conjunto.slug} repetido (também em ${anterior})`);
    else vistos.set(r.conjunto.slug, path.basename(r.arquivo));
  }
  const nivelamentos = resultado.filter((r) => r.conjunto?.tipo === 'nivelamento');
  if (nivelamentos.length > 1) nivelamentos.slice(1).forEach((r) => r.erros.push('só pode haver um teste de nível'));
  return resultado;
}

export function dadosConjunto(c: ConjuntoConteudo) {
  return {
    tipo: c.tipo,
    ordem: c.ordem,
    titulo: c.titulo,
    descricao: c.descricao,
    nivelCodigo: c.nivel ?? null,
    habilidade: c.habilidade ?? null,
    minutos: c.minutos,
    tempoLimiteMin: c.tempoLimiteMin ?? null,
    secoes: c.secoes.map((s) => ({ chave: s.chave, titulo: s.titulo })),
  };
}

export function dadosItensConjunto(c: ConjuntoConteudo) {
  let ordem = 0;
  return c.secoes.flatMap((s) =>
    s.itens.map((i) => ({
      ordem: ++ordem,
      secao: s.chave,
      tipo: i.tipo,
      enunciado: i.enunciado,
      conteudo: i.conteudo,
      gabarito: i.gabarito,
      explicacao: i.explicacao,
    })),
  );
}

/**
 * Importa os conjuntos. Idempotente: um conjunto que já existe só muda com `sobrescrever` (que troca os
 * itens e mantém o status; tentativas abertas com itens apagados são descartadas ao finalizar).
 */
export async function importarConjuntos(
  prisma: PrismaClient,
  opcoes: { publicar?: boolean; sobrescrever?: boolean; dir?: string; modulosExistentes?: Set<string> } = {},
) {
  const arquivos = lerConjuntos(opcoes.dir ?? DIRETORIO_MODALIDADES, opcoes.modulosExistentes);
  const invalidos = arquivos.filter((a) => a.erros.length);
  if (invalidos.length) {
    const detalhe = invalidos.map((a) => `${a.arquivo}:\n  ${a.erros.slice(0, 10).join('\n  ')}`).join('\n');
    throw new Error(`Conteúdo de modalidades inválido (rode npm run conteudo:validar):\n${detalhe}`);
  }
  const resumo = { conjuntosCriados: 0, conjuntosAtualizados: 0 };
  for (const { conjunto: c } of arquivos) {
    if (!c) continue;
    const existente = await prisma.conjunto.findUnique({ where: { slug: c.slug } });
    if (!existente) {
      await prisma.conjunto.create({
        data: {
          ...dadosConjunto(c),
          slug: c.slug,
          status: opcoes.publicar ? 'publicado' : 'revisao',
          itens: { create: dadosItensConjunto(c) },
        },
      });
      resumo.conjuntosCriados++;
    } else if (opcoes.sobrescrever) {
      await prisma.$transaction([
        prisma.itemConjunto.deleteMany({ where: { conjuntoId: existente.id } }),
        prisma.conjunto.update({
          where: { id: existente.id },
          data: { ...dadosConjunto(c), itens: { create: dadosItensConjunto(c) } },
        }),
      ]);
      resumo.conjuntosAtualizados++;
    }
  }
  return resumo;
}
