// Propostas de redação (docs/plano-modalidades.md §3.4): prisma/conteudo/modalidades/redacoes.json,
// uma lista de propostas. Importadas como `revisao` (ou `publicado` com --publicar), como o resto do conteúdo.
import fs from 'fs';
import path from 'path';
import { z } from 'zod';
import type { PrismaClient } from '../../database/generated/prisma/client.js';
import { NIVEIS_MODALIDADES } from './modalidades.js';

const texto = z.string().trim().min(1);

export const propostaSchema = z
  .object({
    slug: z.string().regex(/^[a-z0-9-]+$/, 'slug: só minúsculas, números e -'),
    nivel: z.enum(NIVEIS_MODALIDADES),
    ordem: z.number().int().min(0).default(0),
    titulo: texto,
    enunciado: texto, // a situação e a tarefa, em PT
    instrucoes: z.array(texto).min(1).max(6), // o que o texto precisa ter
    minPalavras: z.number().int().min(10).max(300),
    maxPalavras: z.number().int().min(15).max(400),
  })
  .refine((p) => p.maxPalavras > p.minPalavras, { message: 'maxPalavras precisa ser maior que minPalavras' });

export type PropostaConteudo = z.infer<typeof propostaSchema>;

export function lerPropostas(arquivo: string): { propostas: PropostaConteudo[]; erros: string[] } {
  if (!fs.existsSync(arquivo)) return { propostas: [], erros: [] };
  let json: unknown;
  try {
    json = JSON.parse(fs.readFileSync(arquivo, 'utf-8'));
  } catch (e) {
    return { propostas: [], erros: [`JSON inválido: ${(e as Error).message}`] };
  }
  const r = z.array(propostaSchema).safeParse(json);
  if (!r.success)
    return { propostas: [], erros: r.error.issues.map((i) => `${i.path.length ? i.path.join('.') + ': ' : ''}${i.message}`) };
  const slugs = r.data.map((p) => p.slug);
  const repetidos = slugs.filter((s, i) => slugs.indexOf(s) !== i);
  return { propostas: r.data, erros: repetidos.map((s) => `slug ${s} repetido`) };
}

export function arquivoPropostas(dirModalidades: string) {
  return path.join(dirModalidades, 'redacoes.json');
}

/** Idempotente: uma proposta que já existe só muda com `sobrescrever` (o status é mantido). */
export async function importarPropostas(
  prisma: PrismaClient,
  dirModalidades: string,
  opcoes: { publicar?: boolean; sobrescrever?: boolean } = {},
) {
  const { propostas, erros } = lerPropostas(arquivoPropostas(dirModalidades));
  if (erros.length) throw new Error(`redacoes.json inválido (rode npm run conteudo:validar):\n  ${erros.join('\n  ')}`);
  const resumo = { propostasCriadas: 0 };
  for (const p of propostas) {
    const dados = {
      nivelCodigo: p.nivel,
      ordem: p.ordem,
      titulo: p.titulo,
      enunciado: p.enunciado,
      instrucoes: p.instrucoes,
      minPalavras: p.minPalavras,
      maxPalavras: p.maxPalavras,
    };
    const existente = await prisma.propostaRedacao.findUnique({ where: { slug: p.slug } });
    if (!existente) {
      await prisma.propostaRedacao.create({ data: { ...dados, slug: p.slug, status: opcoes.publicar ? 'publicado' : 'revisao' } });
      resumo.propostasCriadas++;
    } else if (opcoes.sobrescrever) {
      await prisma.propostaRedacao.update({ where: { id: existente.id }, data: dados });
    }
  }
  return resumo;
}
