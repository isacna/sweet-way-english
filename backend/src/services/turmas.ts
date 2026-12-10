// Turmas: criação, listagem, detalhe e entrada por código de convite.
import { randomInt } from 'node:crypto';
import { Prisma } from '../database/generated/prisma/client.js';
import { prisma } from '../database/client.js';
import { arquivoResumoSelect } from '../http/arquivoPublico.js';
import { ehErroPrisma, ErroNaoEncontrado, ErroProibido, ErroValidacao } from './erros.js';
import type { UsuarioSessao } from './tipos.js';

const incluirArquivo = { arquivo: { select: arquivoResumoSelect } } as const;

/**
 * Admin (professor com `admin` no banco; ver authenticateToken) vê e gerencia todas as turmas da escola; os demais
 * professores, só as que criaram. Regra única: os serviços de turma, aluno, atividade, entrega e aviso passam por aqui.
 */
export function veTodasAsTurmas(usuario: UsuarioSessao): boolean {
  return usuario.role === 'professor' && usuario.admin === true;
}

/** Filtro Prisma das turmas que este professor pode ver: `{}` para admin, `{ professorId }` para os demais. */
export function turmasDoProfessor(usuario: UsuarioSessao): { professorId?: number } {
  return veTodasAsTurmas(usuario) ? {} : { professorId: usuario.id };
}

export function podeGerenciarTurma(usuario: UsuarioSessao, turma: { professorId: number }): boolean {
  return veTodasAsTurmas(usuario) || turma.professorId === usuario.id;
}

/**
 * Professora dona da turma (ou admin) ou aluno matriculado; os demais recebem 403. Turma inexistente: 404.
 * Devolve a turma (sem relações).
 */
export async function garantirAcessoTurma(usuario: UsuarioSessao, turmaId: number) {
  const turma = await prisma.turma.findUnique({ where: { id: turmaId } });
  if (!turma) throw new ErroNaoEncontrado('Turma não encontrada');
  await conferirAcesso(usuario, turma);
  return turma;
}

async function conferirAcesso(usuario: UsuarioSessao, turma: { id: number; professorId: number }) {
  if (usuario.role === 'professor') {
    if (!podeGerenciarTurma(usuario, turma)) throw new ErroProibido();
    return;
  }
  const matricula = await prisma.matricula.findFirst({ where: { turmaId: turma.id, alunoId: usuario.id } });
  if (!matricula) throw new ErroProibido();
}

/** Turma da professora (ou qualquer uma, para admin); 404 se não existe e 403 se é de outra professora. */
export async function turmaDaProfessora(usuario: UsuarioSessao, turmaId: number) {
  const turma = await prisma.turma.findUnique({ where: { id: turmaId } });
  if (!turma) throw new ErroNaoEncontrado('Turma não encontrada');
  if (!podeGerenciarTurma(usuario, turma)) throw new ErroProibido();
  return turma;
}

export interface NovaTurma {
  nome: string;
  descricao?: string;
}

// Sem 0/O/1/I/L, que se confundem ao digitar o código passado pela professora
const ALFABETO_CONVITE = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
const TAMANHO_CONVITE = 8;

/** Código de convite aleatório (31^8 ≈ 8,5e11): não dá para adivinhar o de outra turma. */
export function gerarCodigoConvite() {
  let codigo = '';
  for (let i = 0; i < TAMANHO_CONVITE; i++) codigo += ALFABETO_CONVITE[randomInt(ALFABETO_CONVITE.length)];
  return codigo;
}

/** Colisão é quase impossível, mas o código é @unique: tenta outro em vez de falhar. */
const TENTATIVAS_CODIGO = 5;

export async function criarTurma(professorId: number, dados: NovaTurma) {
  for (let t = 0; t < TENTATIVAS_CODIGO; t++) {
    try {
      return await prisma.turma.create({
        data: { nome: dados.nome, descricao: dados.descricao, codigoConvite: gerarCodigoConvite(), professorId },
      });
    } catch (err) {
      if (!ehErroPrisma(err, 'P2002')) throw err;
    }
  }
  throw new ErroValidacao('Erro ao criar turma');
}

export async function listarTurmas(usuario: UsuarioSessao) {
  if (usuario.role === 'professor') {
    // Admin vê as turmas de todos: o nome do professor dono vai junto para a tela mostrar de quem é cada uma
    return prisma.turma.findMany({
      where: turmasDoProfessor(usuario),
      include: { _count: { select: { matriculas: true } }, professor: { select: { id: true, nome: true } } },
    });
  }
  const matriculas = await prisma.matricula.findMany({
    where: { alunoId: usuario.id },
    include: { turma: { include: { professor: { select: { nome: true } } } } },
  });
  return matriculas.map((m) => m.turma);
}

/** Turma com atividades, materiais e alunos matriculados. */
export async function detalharTurma(usuario: UsuarioSessao, id: number) {
  const turma = await prisma.turma.findUnique({
    where: { id },
    include: {
      professor: { select: { nome: true } },
      atividades: { include: incluirArquivo },
      materiais: { include: incluirArquivo },
      // Alunos veem só o nome dos colegas (podem ser menores); o e-mail fica com a professora
      matriculas: { include: { aluno: { select: { id: true, nome: true, email: usuario.role === 'professor' } } } },
    },
  });
  if (!turma) throw new ErroNaoEncontrado('Turma não encontrada');
  await conferirAcesso(usuario, turma);
  return turma;
}

/** O aluno entra numa turma pelo código. Cada aluno fica em uma turma só. */
export async function entrarNaTurma(alunoId: number, codigoConvite: string) {
  const jaMatriculado = await prisma.matricula.findFirst({ where: { alunoId } });
  if (jaMatriculado) throw new ErroValidacao('Você já está em uma turma. Não é possível entrar em outra.');

  const turma = await prisma.turma.findUnique({ where: { codigoConvite } });
  if (!turma) throw new ErroNaoEncontrado('Turma não encontrada');

  try {
    await prisma.matricula.create({ data: { alunoId, turmaId: turma.id } });
  } catch (err) {
    if (ehErroPrisma(err, 'P2002')) throw new ErroValidacao('Você já está nesta turma');
    throw err;
  }
}

// ─── Níveis do curso que a turma vê (regra em domain/acessoNiveis.ts) ──────

/** Confere que os códigos são de níveis que existem; devolve a lista sem repetição, na ordem do curso. */
export async function validarCodigosNiveis(niveis: string[] | null): Promise<string[] | null> {
  if (niveis === null) return null;
  const existentes = await prisma.nivel.findMany({
    where: { codigo: { in: niveis } },
    orderBy: { ordem: 'asc' },
    select: { codigo: true },
  });
  if (existentes.length !== new Set(niveis).size) throw new ErroValidacao('Nível inexistente na lista');
  return existentes.map((n) => n.codigo);
}

/** Define os níveis que os alunos desta turma veem (`null` = todos). Dona da turma ou admin. */
export async function definirNiveisTurma(usuario: UsuarioSessao, turmaId: number, niveis: string[] | null) {
  await turmaDaProfessora(usuario, turmaId);
  const lista = await validarCodigosNiveis(niveis);
  await prisma.turma.update({ where: { id: turmaId }, data: { niveisLiberados: lista ?? Prisma.DbNull } });
  return { niveisLiberados: lista };
}
