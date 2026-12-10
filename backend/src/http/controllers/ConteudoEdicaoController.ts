// Professora: criar, editar e excluir módulos e lições da trilha (o conteúdo da lição em si é editado em
// PUT /conteudo/licoes/:id). Conteúdo novo nasce como `rascunho`: nenhum aluno vê até ser publicado.
// Exclusão protege o histórico dos alunos: só apaga o que não está publicado e ainda não tem progresso,
// tentativa, revisão nem anotação de nenhum aluno. Para o resto, a saída é despublicar.
import type { Response } from 'express';
import { z } from 'zod';
import { prisma } from '../../database/client.js';
import type { Prisma } from '../../database/generated/prisma/client.js';
import { ErroConflito, ErroNaoEncontrado } from '../../services/erros.js';
import type { AuthRequest } from '../../types/index.js';
import { id, idCorpo, validar } from '../validacao.js';
import { listaTextos } from './cursoApoio.js';

const paramsId = z.object({ id: id() });
const campo = (rotulo: string, max = 300) =>
  z.string({ error: `Preencha ${rotulo}` }).trim().min(1, `Preencha ${rotulo}`).max(max, `${rotulo} está longo demais`);

const dadosModuloSchema = z.object({
  titulo: campo('o título', 120),
  tema: campo('o tema', 200),
  descricao: campo('a descrição', 1000),
  canDos: z
    .array(z.string().trim().min(1).max(300), { error: 'Informe os objetivos (can-dos)' })
    .min(1, 'Informe pelo menos um objetivo (can-do)')
    .max(10, 'No máximo 10 objetivos'),
  gramatica: campo('a gramática', 1000),
  vocabulario: campo('o vocabulário', 1000),
  funcao: campo('a função comunicativa', 500),
  pronuncia: z.string().trim().max(500).optional().nullable(),
});
const novoModuloSchema = dadosModuloSchema.extend({ nivelId: idCorpo('Escolha o nível') });

const novaLicaoSchema = z.object({
  titulo: campo('o título', 120),
  objetivo: campo('o objetivo', 300),
  minutosEstimados: z
    .number({ error: 'Informe os minutos estimados' })
    .int('Entre 5 e 90 minutos')
    .min(5, 'Entre 5 e 90 minutos')
    .max(90, 'Entre 5 e 90 minutos'),
});

/** Apresentação inicial de uma lição nova: a professora substitui tudo no editor antes de publicar. */
const APRESENTACAO_INICIAL = {
  explicacao: ['Escreva aqui a explicação da lição, em português.'],
  exemplos: [
    { en: 'Example sentence one.', pt: 'Frase de exemplo um.' },
    { en: 'Example sentence two.', pt: 'Frase de exemplo dois.' },
    { en: 'Example sentence three.', pt: 'Frase de exemplo três.' },
  ],
};

function moduloEdicao(m: {
  id: number;
  nivelId: number;
  slug: string;
  ordem: number;
  titulo: string;
  tema: string;
  descricao: string;
  canDos: Prisma.JsonValue;
  gramatica: string;
  vocabulario: string;
  funcao: string;
  pronuncia: string | null;
  status: string;
}) {
  return {
    id: m.id,
    nivelId: m.nivelId,
    slug: m.slug,
    ordem: m.ordem,
    titulo: m.titulo,
    tema: m.tema,
    descricao: m.descricao,
    canDos: listaTextos(m.canDos),
    gramatica: m.gramatica,
    vocabulario: m.vocabulario,
    funcao: m.funcao,
    pronuncia: m.pronuncia,
    status: m.status,
  };
}

/** Primeiro slug livre a partir do número indicado (um arquivo importado depois pode ter usado o próximo). */
async function slugLivre(gerar: (n: number) => string, inicio: number, existe: (slug: string) => Promise<boolean>) {
  for (let n = inicio; n < inicio + 100; n++) if (!(await existe(gerar(n)))) return gerar(n);
  throw new ErroConflito('Não foi possível gerar um identificador para o conteúdo novo');
}

// ─── Módulos ────────────────────────────────────────────────────────────────

export async function getModuloConteudo(req: AuthRequest, res: Response) {
  const { id: moduloId } = validar(paramsId, req.params);
  const m = await prisma.modulo.findUnique({ where: { id: moduloId } });
  if (!m) throw new ErroNaoEncontrado('Módulo não encontrado');
  res.json(moduloEdicao(m));
}

export async function criarModulo(req: AuthRequest, res: Response) {
  const { nivelId, pronuncia, ...dados } = validar(novoModuloSchema, req.body);
  const nivel = await prisma.nivel.findUnique({ where: { id: nivelId }, select: { id: true, codigo: true } });
  if (!nivel) throw new ErroNaoEncontrado('Nível não encontrado');
  const ultimo = await prisma.modulo.findFirst({ where: { nivelId }, orderBy: { ordem: 'desc' }, select: { ordem: true } });
  const ordem = (ultimo?.ordem ?? 0) + 1;
  const prefixo = nivel.codigo.toLowerCase();
  const slug = await slugLivre(
    (n) => `${prefixo}-m${String(n).padStart(2, '0')}`,
    ordem,
    async (s) => (await prisma.modulo.count({ where: { slug: s } })) > 0,
  );
  const m = await prisma.modulo.create({
    data: { ...dados, pronuncia: pronuncia || null, nivelId, ordem, slug, status: 'rascunho' },
  });
  res.status(201).json(moduloEdicao(m));
}

export async function editarModulo(req: AuthRequest, res: Response) {
  const { id: moduloId } = validar(paramsId, req.params);
  const { pronuncia, ...dados } = validar(dadosModuloSchema, req.body);
  const existe = await prisma.modulo.findUnique({ where: { id: moduloId }, select: { id: true } });
  if (!existe) throw new ErroNaoEncontrado('Módulo não encontrado');
  const m = await prisma.modulo.update({ where: { id: moduloId }, data: { ...dados, pronuncia: pronuncia || null } });
  res.json(moduloEdicao(m));
}

/** Quanto do histórico dos alunos depende destas lições/deste teste. */
async function usoPorAlunos(licaoIds: number[], moduloId?: number) {
  const [progressos, notas, revisoes, tentativas] = await Promise.all([
    prisma.progressoLicao.count({ where: { licaoId: { in: licaoIds } } }),
    prisma.notaLicao.count({ where: { licaoId: { in: licaoIds } } }),
    prisma.revisaoItem.count({ where: { exercicio: { licaoId: { in: licaoIds } } } }),
    moduloId ? prisma.tentativaTeste.count({ where: { moduloId } }) : Promise.resolve(0),
  ]);
  return progressos + notas + revisoes + tentativas;
}

export async function excluirModulo(req: AuthRequest, res: Response) {
  const { id: moduloId } = validar(paramsId, req.params);
  const m = await prisma.modulo.findUnique({ where: { id: moduloId }, include: { licoes: { select: { id: true } } } });
  if (!m) throw new ErroNaoEncontrado('Módulo não encontrado');
  if (m.status === 'publicado') throw new ErroConflito('Despublique o módulo antes de excluir');
  if ((await usoPorAlunos(m.licoes.map((l) => l.id), m.id)) > 0)
    throw new ErroConflito('Alunos já estudaram este módulo: ele não pode ser excluído. Deixe-o despublicado.');
  await prisma.modulo.delete({ where: { id: moduloId } });
  res.status(204).send();
}

// ─── Lições ─────────────────────────────────────────────────────────────────

/** Cria uma lição em rascunho no fim do módulo; o conteúdo é preenchido no editor. */
export async function criarLicao(req: AuthRequest, res: Response) {
  const { id: moduloId } = validar(paramsId, req.params);
  const dados = validar(novaLicaoSchema, req.body);
  const m = await prisma.modulo.findUnique({ where: { id: moduloId }, select: { id: true, slug: true } });
  if (!m) throw new ErroNaoEncontrado('Módulo não encontrado');
  const ultima = await prisma.licao.findFirst({ where: { moduloId }, orderBy: { ordem: 'desc' }, select: { ordem: true } });
  const ordem = (ultima?.ordem ?? 0) + 1;
  const slug = await slugLivre(
    (n) => `${m.slug}-l${n}`,
    ordem,
    async (s) => (await prisma.licao.count({ where: { slug: s } })) > 0,
  );
  const l = await prisma.licao.create({
    data: { ...dados, moduloId, ordem, slug, status: 'rascunho', apresentacao: APRESENTACAO_INICIAL },
    select: { id: true, slug: true, ordem: true, titulo: true, status: true },
  });
  res.status(201).json(l);
}

export async function excluirLicao(req: AuthRequest, res: Response) {
  const { id: licaoId } = validar(paramsId, req.params);
  const l = await prisma.licao.findUnique({ where: { id: licaoId }, select: { id: true, status: true } });
  if (!l) throw new ErroNaoEncontrado('Lição não encontrada');
  if (l.status === 'publicado') throw new ErroConflito('Despublique a lição antes de excluir');
  if ((await usoPorAlunos([l.id])) > 0)
    throw new ErroConflito('Alunos já estudaram esta lição: ela não pode ser excluída. Deixe-a despublicada.');
  await prisma.licao.delete({ where: { id: licaoId } });
  res.status(204).send();
}

// ─── Níveis (seções da trilha: A1, A2, B1…) ─────────────────────────────────
// Um nível novo entra no fim da trilha e só aparece para o aluno quando tiver módulo publicado.
const dadosNivelSchema = z.object({
  nome: campo('o nome', 80),
  descricao: z.string().trim().max(500, 'A descrição está longa demais').optional().nullable(),
});
const novoNivelSchema = dadosNivelSchema.extend({
  codigo: z
    .string({ error: 'Preencha o código' })
    .trim()
    .toUpperCase()
    .regex(/^[A-Z][A-Z0-9]{0,5}$/, 'Código: letras e números, sem espaço, até 6 (ex.: A3, B1)'),
});

const nivelEdicao = (n: { id: number; codigo: string; nome: string; descricao: string | null; ordem: number }) => ({
  id: n.id,
  codigo: n.codigo,
  nome: n.nome,
  descricao: n.descricao,
  ordem: n.ordem,
});

/** POST /professor/conteudo/niveis */
export async function criarNivel(req: AuthRequest, res: Response) {
  const { codigo, nome, descricao } = validar(novoNivelSchema, req.body);
  if (await prisma.nivel.findUnique({ where: { codigo }, select: { id: true } })) {
    throw new ErroConflito(`Já existe um nível com o código ${codigo}`);
  }
  const ultimo = await prisma.nivel.findFirst({ orderBy: { ordem: 'desc' }, select: { ordem: true } });
  const n = await prisma.nivel.create({
    data: { codigo, nome, descricao: descricao || null, ordem: (ultimo?.ordem ?? 0) + 1 },
  });
  res.status(201).json(nivelEdicao(n));
}

/** PUT /professor/conteudo/niveis/:id — nome e descrição (o código fica: está nos slugs dos módulos e nas regras de turma). */
export async function editarNivel(req: AuthRequest, res: Response) {
  const { id: nivelId } = validar(paramsId, req.params);
  const { nome, descricao } = validar(dadosNivelSchema, req.body);
  if (!(await prisma.nivel.findUnique({ where: { id: nivelId }, select: { id: true } }))) {
    throw new ErroNaoEncontrado('Nível não encontrado');
  }
  const n = await prisma.nivel.update({ where: { id: nivelId }, data: { nome, descricao: descricao || null } });
  res.json(nivelEdicao(n));
}

/** DELETE /professor/conteudo/niveis/:id — só um nível vazio (sem módulos nem certificados). */
export async function excluirNivel(req: AuthRequest, res: Response) {
  const { id: nivelId } = validar(paramsId, req.params);
  const n = await prisma.nivel.findUnique({
    where: { id: nivelId },
    select: { id: true, _count: { select: { modulos: true, certificados: true } } },
  });
  if (!n) throw new ErroNaoEncontrado('Nível não encontrado');
  if (n._count.modulos > 0 || n._count.certificados > 0) {
    throw new ErroConflito('Só dá para excluir um nível sem módulos. Exclua ou mova os módulos antes.');
  }
  await prisma.nivel.delete({ where: { id: nivelId } });
  res.status(204).end();
}
