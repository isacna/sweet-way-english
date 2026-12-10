// Progresso dos alunos no curso autoguiado, visto pela professora (requireRole('professor')).
import { Response } from 'express';
import { z } from 'zod';
import { prisma } from '../../database/client.js';
import { ErroNaoEncontrado, ErroValidacao } from '../../services/erros.js';
import { id, validar } from '../validacao.js';
import { Prisma } from '../../database/generated/prisma/client.js';
import { lerNiveis, niveisVisiveis } from '../../domain/acessoNiveis.js';
import { turmasDoProfessor, validarCodigosNiveis } from '../../services/turmas.js';
import { montarFichaAluno } from '../../services/fichaAluno.js';
import type { UsuarioSessao } from '../../services/tipos.js';
import { AuthRequest } from '../../types/index.js';
import { ofensivaVigente } from '../../domain/progresso.js';
import { filtroRevisaoPendente, idParam } from './cursoApoio.js';

const PUBLICADO = 'publicado' as const;

/** Valor de `?turmaId=` que lista os alunos sem nenhuma matrícula (cadastro público). */
export const SEM_TURMA = 'sem-turma';

type AlunoBase = { id: number; nome: string; email: string; turmas: { id: number; nome: string }[] };

/**
 * `?turmaId=` vazio: alunos das turmas do professor. `?turmaId=<id>`: só aquela turma (404 se não é dele).
 * `?turmaId=sem-turma`: alunos sem nenhuma matrícula (cadastro público). No piloto, qualquer professor os vê
 * (não só admins): ainda não pertencem a ninguém e a professora precisa acompanhá-los.
 */
export async function progressoAlunos(req: AuthRequest, res: Response) {
  let turmaId: number | null = null;
  const semTurma = req.query.turmaId === SEM_TURMA;
  if (!semTurma && req.query.turmaId !== undefined && req.query.turmaId !== '') {
    turmaId = idParam(req.query.turmaId);
    if (!turmaId) {
      res.status(400).json({ error: 'Turma inválida' });
      return;
    }
    const turma = await prisma.turma.findFirst({ where: { id: turmaId, ...turmasDoProfessor(req.user) }, select: { id: true } });
    if (!turma) {
      res.status(404).json({ error: 'Turma não encontrada' });
      return;
    }
  }

  const agora = new Date();
  const [modulos, alunosBase] = await Promise.all([
    prisma.modulo.findMany({
      where: { status: PUBLICADO },
      orderBy: [{ nivel: { ordem: 'asc' } }, { ordem: 'asc' }],
      select: { id: true, slug: true, ordem: true, titulo: true, _count: { select: { licoes: { where: { status: PUBLICADO } } } } },
    }),
    semTurma ? alunosSemTurma() : alunosDasTurmas(req.user, turmaId),
  ]);

  const alunosPorId = new Map<number, AlunoBase>(alunosBase.map((a) => [a.id, a]));
  const ids = [...alunosPorId.keys()];

  const [perfis, concluidas, tentativas, revisoes, matriculasDosAlunos] = ids.length
    ? await Promise.all([
        prisma.perfilAprendiz.findMany({ where: { usuarioId: { in: ids } } }),
        prisma.progressoLicao.findMany({
          where: { usuarioId: { in: ids }, concluida: true, licao: { status: PUBLICADO } },
          select: { usuarioId: true, licao: { select: { moduloId: true } } },
        }),
        prisma.tentativaTeste.findMany({
          where: { usuarioId: { in: ids }, finalizadaEm: { not: null } },
          select: { usuarioId: true, moduloId: true, aprovado: true, percentual: true },
        }),
        prisma.revisaoItem.findMany({
          where: filtroRevisaoPendente({ in: ids }, agora),
          select: { usuarioId: true },
        }),
        // Todas as turmas de cada aluno (também de outros professores): a regra de níveis soma todas.
        // Alunos sem turma não têm matrícula: nem consulta.
        semTurma
          ? Promise.resolve([] as { alunoId: number; turma: { niveisLiberados: unknown } }[])
          : prisma.matricula.findMany({
              where: { alunoId: { in: ids } },
              select: { alunoId: true, turma: { select: { niveisLiberados: true } } },
            }),
      ])
    : [[], [], [], [], []];
  const regrasDasTurmas = new Map<number, unknown[]>();
  for (const m of matriculasDosAlunos) {
    regrasDasTurmas.set(m.alunoId, [...(regrasDasTurmas.get(m.alunoId) ?? []), m.turma.niveisLiberados]);
  }

  const perfilPorAluno = new Map(perfis.map((p) => [p.usuarioId, p]));
  const contar = <K>(m: Map<K, number>, k: K) => m.set(k, (m.get(k) ?? 0) + 1);
  const licoesPor = new Map<string, number>();
  for (const c of concluidas) contar(licoesPor, `${c.usuarioId}:${c.licao.moduloId}`);
  const revisoesPor = new Map<number, number>();
  for (const r of revisoes) contar(revisoesPor, r.usuarioId);

  const alunos = [...alunosPorId.values()]
    .sort((x, y) => x.nome.localeCompare(y.nome, 'pt-BR'))
    .map((a) => {
      const perfil = perfilPorAluno.get(a.id);
      return {
        id: a.id,
        nome: a.nome,
        email: a.email,
        xp: perfil?.xp ?? 0,
        ofensivaAtual: perfil ? ofensivaVigente(perfil, agora) : 0,
        ultimoEstudoEm: perfil?.ultimoEstudoEm?.toISOString() ?? null,
        revisoesPendentes: revisoesPor.get(a.id) ?? 0,
        // Módulo onde o aluno começa (teste de nível ou escolhido pela professora); os anteriores ficam liberados
        pontoPartidaModuloId: perfil?.pontoPartidaModuloId ?? null,
        // Regra só deste aluno (null = segue a turma) e o resultado: níveis que ele vê (null = todos) e de onde vem
        niveisLiberados: lerNiveis(perfil?.niveisLiberados),
        ...(({ niveis, origem }) => ({ niveisVisiveis: niveis, origemNiveis: origem }))(
          niveisVisiveis({ doAluno: perfil?.niveisLiberados ?? null, dasTurmas: regrasDasTurmas.get(a.id) ?? [] }),
        ),
        turmas: a.turmas,
        modulos: modulos.map((m) => {
          const doModulo = tentativas.filter((t) => t.usuarioId === a.id && t.moduloId === m.id);
          const percentuais = doModulo.map((t) => t.percentual).filter((p): p is number => typeof p === 'number');
          return {
            moduloId: m.id,
            licoesConcluidas: licoesPor.get(`${a.id}:${m.id}`) ?? 0,
            testeAprovado: doModulo.some((t) => t.aprovado === true),
            melhorPercentualTeste: percentuais.length ? Math.max(...percentuais) : null,
            tentativasTeste: doModulo.length,
          };
        }),
      };
    });

  res.json({
    modulos: modulos.map((m) => ({ id: m.id, slug: m.slug, ordem: m.ordem, titulo: m.titulo, totalLicoes: m._count.licoes })),
    alunos,
  });
}

/** Alunos das turmas do professor (admin: de todas as turmas). */
async function alunosDasTurmas(ator: UsuarioSessao, turmaId: number | null): Promise<AlunoBase[]> {
  const matriculas = await prisma.matricula.findMany({
    where: { turma: { ...turmasDoProfessor(ator), ...(turmaId && { id: turmaId }) }, aluno: { papel: 'aluno' } },
    include: {
      aluno: { select: { id: true, nome: true, email: true } },
      turma: { select: { id: true, nome: true } },
    },
  });
  const porId = new Map<number, AlunoBase>();
  for (const m of matriculas) {
    const a = porId.get(m.aluno.id) ?? { ...m.aluno, turmas: [] };
    if (!a.turmas.some((t) => t.id === m.turma.id)) a.turmas.push(m.turma);
    porId.set(a.id, a);
  }
  return [...porId.values()];
}

async function alunosSemTurma(): Promise<AlunoBase[]> {
  const alunos = await prisma.usuario.findMany({
    where: { papel: 'aluno', matriculas: { none: {} } },
    select: { id: true, nome: true, email: true },
  });
  return alunos.map((a) => ({ ...a, turmas: [] }));
}

// ─── Ponto de partida escolhido pela professora ─────────────────────────────

const paramsAluno = z.object({ id: id() });
const pontoPartidaSchema = z.object({
  moduloId: z.number({ error: 'Escolha um módulo ou "do início"' }).int().positive().nullable(),
});

/**
 * PUT /professor/progresso/alunos/:id/ponto-partida — `{ moduloId }` coloca o aluno direto nesse módulo, com o mesmo
 * efeito do teste de nível: os módulos anteriores ficam liberados (sem contar como aprovados; o certificado continua
 * exigindo os testes). `{ moduloId: null }` volta ao começo. Vale para alunos das turmas da professora e para os sem
 * turma (a mesma regra da lista de progresso).
 */
/**
 * Aluno que esta professora pode configurar: das turmas dela (admin: de qualquer turma) ou sem turma — a mesma regra
 * da lista de progresso. Outro aluno: 404. Usado pelo ponto de partida e pelos níveis do aluno.
 */
async function garantirAlunoConfiguravel(ator: UsuarioSessao, alunoId: number) {
  const aluno = await prisma.usuario.findFirst({
    where: {
      id: alunoId,
      papel: 'aluno',
      OR: [{ matriculas: { some: { turma: turmasDoProfessor(ator) } } }, { matriculas: { none: {} } }],
    },
    select: { id: true },
  });
  if (!aluno) throw new ErroNaoEncontrado('Aluno não encontrado');
}

export async function definirPontoPartida(req: AuthRequest, res: Response) {
  const { id: alunoId } = validar(paramsAluno, req.params);
  const { moduloId } = validar(pontoPartidaSchema, req.body);
  await garantirAlunoConfiguravel(req.user, alunoId);

  if (moduloId !== null) {
    const modulo = await prisma.modulo.findFirst({ where: { id: moduloId, status: PUBLICADO }, select: { id: true } });
    if (!modulo) throw new ErroValidacao('Escolha um módulo publicado');
  }

  await prisma.perfilAprendiz.upsert({
    where: { usuarioId: alunoId },
    create: { usuarioId: alunoId, pontoPartidaModuloId: moduloId },
    update: { pontoPartidaModuloId: moduloId },
  });
  res.json({ pontoPartidaModuloId: moduloId });
}

// ─── Níveis que o aluno vê (regra em domain/acessoNiveis.ts) ───────────────

/** `{ niveis: ['A1'] }` define a lista; `{ niveis: null }` tira a regra (volta a seguir a turma, ou tudo). */
export const niveisSchema = z.object({
  niveis: z
    .array(z.string().trim().min(1).max(10), { error: 'Envie a lista de níveis ou null' })
    .min(1, 'Escolha ao menos um nível (ou volte para "igual à turma")')
    .max(20)
    .nullable(),
});

/** GET /professor/progresso/niveis — níveis com algum módulo publicado, para as telas de liberação. */
export async function listarNiveisPublicados(_req: AuthRequest, res: Response) {
  const niveis = await prisma.nivel.findMany({
    where: { modulos: { some: { status: PUBLICADO } } },
    orderBy: { ordem: 'asc' },
    select: { codigo: true, nome: true },
  });
  res.json(niveis);
}

/** PUT /professor/progresso/alunos/:id/niveis — níveis que este aluno vê (sobrepõe a turma). */
export async function definirNiveisAluno(req: AuthRequest, res: Response) {
  const { id: alunoId } = validar(paramsAluno, req.params);
  const { niveis } = validar(niveisSchema, req.body);
  await garantirAlunoConfiguravel(req.user, alunoId);
  const lista = await validarCodigosNiveis(niveis);
  await prisma.perfilAprendiz.upsert({
    where: { usuarioId: alunoId },
    create: { usuarioId: alunoId, niveisLiberados: lista ?? Prisma.DbNull },
    update: { niveisLiberados: lista ?? Prisma.DbNull },
  });
  res.json({ niveisLiberados: lista });
}

/** GET /professor/progresso/alunos/:id/ficha — tudo sobre o aluno numa página (mesma regra de acesso do ponto de partida). */
export async function fichaAluno(req: AuthRequest, res: Response) {
  const { id: alunoId } = validar(paramsAluno, req.params);
  await garantirAlunoConfiguravel(req.user, alunoId);
  res.json(await montarFichaAluno(req.user, alunoId));
}
