// Ficha do aluno para a professora (GET /professor/progresso/alunos/:id/ficha): dados e responsável, curso,
// turmas e entregas, prática, simulados e redações, numa resposta só. Só lê; não há tabela nova.
// Quem pode abrir: a mesma regra do ponto de partida (aluno das turmas da professora, de qualquer turma para admin,
// ou sem turma). Turmas e entregas: só as que a professora pode ver.
import { prisma } from '../database/client.js';
import { acessoNiveisDoAluno, carregarTrilha, perfilPublico } from '../http/controllers/cursoApoio.js';
import { lerNiveis } from '../domain/acessoNiveis.js';
import type { UsuarioSessao } from './tipos.js';
import { turmasDoProfessor } from './turmas.js';

const MAX_RECENTES = 8;

type Recente = { quando: Date; oQue: string; resultado: string; tom: 'ok' | 'alerta' | 'erro' | 'neutro' };

export async function montarFichaAluno(ator: UsuarioSessao, alunoId: number, agora = new Date()) {
  const filtroTurma = turmasDoProfessor(ator);
  const [
    usuario,
    perfil,
    perfilBruto,
    acesso,
    trilha,
    tentativasTeste,
    matriculas,
    tentativasConjunto,
    redacoes,
    aparelhos,
    certificados,
    totaisPorNivel,
  ] = await Promise.all([
    prisma.usuario.findUniqueOrThrow({
      where: { id: alunoId },
      select: {
        id: true,
        nome: true,
        email: true,
        criadoEm: true,
        dataNascimento: true,
        responsavelNome: true,
        responsavelEmail: true,
        consentimentoResponsavelEm: true,
      },
    }),
    perfilPublico(alunoId, agora),
    prisma.perfilAprendiz.findUnique({
      where: { usuarioId: alunoId },
      select: { ultimoEstudoEm: true, lembretePushHora: true, pontoPartidaModuloId: true, niveisLiberados: true },
    }),
    acessoNiveisDoAluno(alunoId),
    // Trilha completa: a professora vê também o que está escondido para o aluno
    carregarTrilha(alunoId, agora, prisma, { todosOsNiveis: true }),
    prisma.tentativaTeste.findMany({
      where: { usuarioId: alunoId, finalizadaEm: { not: null } },
      select: { moduloId: true, aprovado: true, percentual: true, finalizadaEm: true, modulo: { select: { slug: true } } },
    }),
    prisma.matricula.findMany({
      where: { alunoId, turma: filtroTurma },
      select: {
        turma: {
          select: {
            id: true,
            nome: true,
            professor: { select: { nome: true } },
            atividades: {
              orderBy: { dataEntrega: 'desc' },
              select: {
                id: true,
                titulo: true,
                dataEntrega: true,
                submissoes: {
                  where: { alunoId },
                  select: { status: true, dataEnvio: true, feedback: { select: { nota: true, comentario: true } } },
                },
              },
            },
          },
        },
      },
    }),
    prisma.tentativaConjunto.findMany({
      where: { usuarioId: alunoId, finalizadaEm: { not: null } },
      orderBy: { finalizadaEm: 'desc' },
      select: {
        percentual: true,
        noTempo: true,
        resultado: true,
        finalizadaEm: true,
        conjunto: { select: { id: true, tipo: true, titulo: true, nivelCodigo: true } },
      },
    }),
    prisma.redacao.findMany({
      where: { usuarioId: alunoId, status: { not: 'rascunho' } },
      orderBy: { enviadaEm: 'desc' },
      select: {
        status: true,
        enviadaEm: true,
        notaConteudo: true,
        notaOrganizacao: true,
        notaLinguagem: true,
        comentario: true,
        proposta: { select: { titulo: true, nivelCodigo: true } },
      },
    }),
    prisma.inscricaoPush.count({ where: { usuarioId: alunoId } }),
    prisma.certificado.findMany({ where: { usuarioId: alunoId }, select: { nivelId: true, codigo: true, emitidoEm: true } }),
    prisma.modulo.groupBy({ by: ['nivelId'], _count: { _all: true } }),
  ]);

  // ─── Curso: módulos por nível, com lições, teste e se o aluno vê ─────────
  const testesPorModulo = new Map<number, { aprovado: boolean; melhor: number | null; tentativas: number }>();
  for (const t of tentativasTeste) {
    const atual = testesPorModulo.get(t.moduloId) ?? { aprovado: false, melhor: null, tentativas: 0 };
    atual.aprovado ||= t.aprovado === true;
    if (typeof t.percentual === 'number') atual.melhor = Math.max(atual.melhor ?? 0, t.percentual);
    atual.tentativas++;
    testesPorModulo.set(t.moduloId, atual);
  }
  const visiveis = acesso.niveis;
  const totalModulos = new Map(totaisPorNivel.map((g) => [g.nivelId, g._count._all]));
  let licoesTotal = 0;
  let licoesFeitas = 0;
  const niveis = trilha.niveis
    .filter((n) => n.modulos.length > 0)
    .map((n) => {
      const modulos = n.modulos.map((m) => {
        const feitas = m.licoes.filter((l) => trilha.progressoPorLicao.get(l.id)?.concluida).length;
        licoesTotal += m.licoes.length;
        licoesFeitas += feitas;
        return {
          id: m.id,
          slug: m.slug,
          ordem: m.ordem,
          titulo: m.titulo,
          totalLicoes: m.licoes.length,
          licoesConcluidas: feitas,
          teste: testesPorModulo.get(m.id) ?? { aprovado: false, melhor: null, tentativas: 0 },
          liberadoPeloPontoDePartida: trilha.estados.get(m.id)?.dispensado === true,
        };
      });
      const certificado = certificados.find((c) => c.nivelId === n.id) ?? null;
      return {
        codigo: n.codigo,
        nome: n.nome,
        visivel: visiveis === null || visiveis.includes(n.codigo),
        totalModulos: Math.max(totalModulos.get(n.id) ?? 0, modulos.length),
        modulosAprovados: modulos.filter((m) => m.teste.aprovado).length,
        certificado: certificado ? { codigo: certificado.codigo, emitidoEm: certificado.emitidoEm } : null,
        modulos,
      };
    });

  // ─── Teste de nível, prática e simulados ─────────────────────────────────
  const nivelamento = tentativasConjunto.find((t) => t.conjunto.tipo === 'nivelamento') ?? null;
  const resultadoNivel = (nivelamento?.resultado ?? null) as { pontoPartida?: string; nivel?: string } | null;
  const praticasMap = new Map<number, { titulo: string; nivel: string | null; melhor: number; vezes: number; ultima: Date }>();
  for (const t of tentativasConjunto.filter((x) => x.conjunto.tipo === 'pratica')) {
    const p = praticasMap.get(t.conjunto.id) ?? {
      titulo: t.conjunto.titulo,
      nivel: t.conjunto.nivelCodigo,
      melhor: 0,
      vezes: 0,
      ultima: t.finalizadaEm!,
    };
    p.melhor = Math.max(p.melhor, t.percentual ?? 0);
    p.vezes++;
    praticasMap.set(t.conjunto.id, p);
  }
  const simulados = tentativasConjunto
    .filter((t) => t.conjunto.tipo === 'simulado')
    .map((t) => ({ titulo: t.conjunto.titulo, data: t.finalizadaEm, percentual: t.percentual, noTempo: t.noTempo }));

  // ─── Turmas e entregas ───────────────────────────────────────────────────
  const turmas = matriculas.map(({ turma }) => ({
    id: turma.id,
    nome: turma.nome,
    professor: turma.professor.nome,
    atividades: turma.atividades.map((a) => {
      const s = a.submissoes[0];
      return {
        id: a.id,
        titulo: a.titulo,
        prazo: a.dataEntrega,
        // pendente/corrigido/aprovado/reprovado (há entrega) ou a_fazer/atrasada (não há)
        situacao: s ? (s.status as string) : a.dataEntrega < agora ? 'atrasada' : 'a_fazer',
        enviadaEm: s?.dataEnvio ?? null,
        nota: s?.feedback?.nota ?? null,
        comentario: s?.feedback?.comentario ?? null,
      };
    }),
  }));

  // ─── Últimas atividades (mistura tudo, as mais recentes primeiro) ────────
  const recentes: Recente[] = [];
  for (const m of trilha.modulos) {
    for (const l of m.licoes) {
      const p = trilha.progressoPorLicao.get(l.id);
      if (p?.concluida && p.concluidaEm) {
        recentes.push({
          quando: p.concluidaEm,
          oQue: `Lição ${m.slug.toUpperCase()} · ${l.titulo}`,
          resultado: `concluída · ${p.melhorPercentual}%`,
          tom: 'ok',
        });
      }
    }
  }
  for (const t of tentativasTeste) {
    recentes.push({
      quando: t.finalizadaEm!,
      oQue: `Teste do módulo ${t.modulo.slug.toUpperCase()}`,
      resultado: `${t.aprovado ? 'aprovado' : 'não aprovado'} · ${t.percentual ?? 0}%`,
      tom: t.aprovado ? 'ok' : 'erro',
    });
  }
  for (const t of tentativasConjunto) {
    const tipo = t.conjunto.tipo === 'pratica' ? 'Prática' : t.conjunto.tipo === 'simulado' ? 'Simulado' : 'Teste de nível';
    recentes.push({ quando: t.finalizadaEm!, oQue: `${tipo} · ${t.conjunto.titulo}`, resultado: `${t.percentual ?? 0}%`, tom: 'neutro' });
  }
  for (const turma of turmas) {
    for (const a of turma.atividades) {
      if (a.enviadaEm) {
        recentes.push({
          quando: a.enviadaEm,
          oQue: `Entrega “${a.titulo}” (${turma.nome})`,
          resultado: a.situacao === 'pendente' ? 'aguardando correção' : a.situacao,
          tom: a.situacao === 'pendente' ? 'alerta' : 'ok',
        });
      }
    }
  }
  for (const r of redacoes) {
    if (r.enviadaEm) {
      recentes.push({
        quando: r.enviadaEm,
        oQue: `Redação · ${r.proposta.titulo}`,
        resultado: r.status === 'corrigida' ? 'corrigida' : 'aguardando correção',
        tom: r.status === 'corrigida' ? 'ok' : 'alerta',
      });
    }
  }
  recentes.sort((a, b) => b.quando.getTime() - a.quando.getTime());

  return {
    aluno: usuario,
    resumo: {
      ...perfil,
      ultimoEstudoEm: perfilBruto?.ultimoEstudoEm ?? null,
      licoesConcluidas: licoesFeitas,
      licoesTotal,
      lembretePushHora: perfilBruto?.lembretePushHora ?? null,
      aparelhosPush: aparelhos,
    },
    trilha: {
      niveisLiberados: lerNiveis(perfilBruto?.niveisLiberados),
      niveisVisiveis: acesso.niveis,
      origemNiveis: acesso.origem,
      pontoPartidaModuloId: perfilBruto?.pontoPartidaModuloId ?? null,
      testeDeNivel: nivelamento
        ? {
            feitoEm: nivelamento.finalizadaEm,
            nivel: resultadoNivel?.nivel ?? null,
            pontoPartida: resultadoNivel?.pontoPartida ?? null,
          }
        : null,
      niveis,
    },
    turmas,
    praticas: [...praticasMap.values()].sort((a, b) => b.ultima.getTime() - a.ultima.getTime()),
    simulados,
    redacoes: redacoes.map((r) => ({
      proposta: r.proposta.titulo,
      nivel: r.proposta.nivelCodigo,
      status: r.status,
      enviadaEm: r.enviadaEm,
      notas:
        r.status === 'corrigida'
          ? { conteudo: r.notaConteudo, organizacao: r.notaOrganizacao, linguagem: r.notaLinguagem }
          : null,
      comentario: r.comentario,
    })),
    recentes: recentes.slice(0, MAX_RECENTES),
  };
}

export type FichaAluno = Awaited<ReturnType<typeof montarFichaAluno>>;
