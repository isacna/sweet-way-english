// Regras de desbloqueio da trilha (funções puras, sem banco).
//  - Primeiro módulo publicado: liberado. Módulo N: liberado quando o teste do módulo N−1 foi aprovado.
//  - Lição 1 de um módulo liberado: liberada. Lição N: liberada quando a N−1 está concluída.
//    Em um módulo liberado cujo teste já foi aprovado, todas as lições ficam liberadas (ver "adiantar").
//  - Teste: disponível quando todas as lições publicadas do módulo estão concluídas e não está em espera
//    (ESPERA_REPROVACAO_HORAS após uma reprovação).
//  - Adiantar o teste (nivelamento): em um módulo liberado e ainda não aprovado, quem já sabe o conteúdo pode
//    fazer o teste sem concluir as lições. Aprovado: o módulo conta como aprovado e o próximo é liberado, como
//    sempre; as lições continuam "não concluídas" (é a verdade), só que abertas. Reprovado: a mesma espera.
//  - Ponto de partida (teste de nível, docs/plano-modalidades.md): os módulos antes dele ficam liberados e
//    "dispensados" (todas as lições abertas) e o próprio ponto de partida fica liberado. Nada disso conta como
//    aprovado: o módulo seguinte ao ponto de partida ainda exige o teste dele, e o certificado exige todos.
import { ESPERA_REPROVACAO_HORAS } from './progresso.js';

const HORA_MS = 60 * 60 * 1000;

/** Módulo publicado, com as lições publicadas — ambos já na ordem da trilha. */
export interface ModuloDaTrilha {
  id: number;
  licoes: { id: number }[];
}

/** Tentativa de teste finalizada. */
export interface TentativaFinalizada {
  moduloId: number;
  aprovado: boolean | null;
  percentual: number | null;
  finalizadaEm: Date | null;
}

export interface EstadoLicao {
  desbloqueada: boolean;
  concluida: boolean;
}

export interface EstadoModulo {
  desbloqueado: boolean;
  licoes: Map<number, EstadoLicao>;
  licoesConcluidas: number;
  totalLicoes: number;
  todasConcluidas: boolean;
  aprovado: boolean;
  melhorPercentual: number | null;
  tentativas: number;
  bloqueadoAte: Date | null;
  testeDisponivel: boolean;
  /** Pode fazer o teste sem ter concluído as lições: liberado, não aprovado, lições faltando, fora da espera. */
  podeAdiantar: boolean;
  /** Antes do ponto de partida do teste de nível e ainda não aprovado: liberado com as lições abertas. */
  dispensado: boolean;
  proximoModuloId: number | null;
}

/** Fim da espera após a última tentativa, se ela foi reprovada e a espera ainda não acabou. */
export function bloqueadoAte(tentativas: TentativaFinalizada[], agora = new Date()): Date | null {
  const finalizadas = tentativas.filter((t) => t.finalizadaEm);
  if (!finalizadas.length) return null;
  const ultima = finalizadas.reduce((a, b) => (b.finalizadaEm!.getTime() > a.finalizadaEm!.getTime() ? b : a));
  if (ultima.aprovado) return null;
  const fim = new Date(ultima.finalizadaEm!.getTime() + ESPERA_REPROVACAO_HORAS * HORA_MS);
  return fim.getTime() > agora.getTime() ? fim : null;
}

export function calcularTrilha(
  modulos: ModuloDaTrilha[],
  licoesConcluidas: Set<number>,
  tentativas: TentativaFinalizada[],
  agora = new Date(),
  pontoPartidaId: number | null = null,
): Map<number, EstadoModulo> {
  const estados = new Map<number, EstadoModulo>();
  let anteriorAprovado = true; // o primeiro módulo da trilha está sempre liberado
  // Ponto de partida não publicado (ou de outra trilha): ignorado
  const idxPartida = pontoPartidaId === null ? -1 : modulos.findIndex((m) => m.id === pontoPartidaId);

  modulos.forEach((m, idx) => {
    const desbloqueado = anteriorAprovado || idx <= idxPartida;
    const doModulo = tentativas.filter((t) => t.moduloId === m.id && t.finalizadaEm);
    const aprovado = doModulo.some((t) => t.aprovado === true);
    const dispensado = idx < idxPartida && !aprovado;
    const percentuais = doModulo.map((t) => t.percentual).filter((p): p is number => typeof p === 'number');

    const licoes = new Map<number, EstadoLicao>();
    let anteriorConcluida = true;
    for (const l of m.licoes) {
      const concluida = licoesConcluidas.has(l.id);
      // Módulo aprovado (ex.: teste adiantado) ou dispensado: todas as lições abertas
      licoes.set(l.id, { desbloqueada: desbloqueado && (anteriorConcluida || aprovado || dispensado), concluida });
      anteriorConcluida = concluida;
    }
    const concluidas = m.licoes.filter((l) => licoesConcluidas.has(l.id)).length;
    const todasConcluidas = concluidas === m.licoes.length;
    const espera = bloqueadoAte(doModulo, agora);

    estados.set(m.id, {
      desbloqueado,
      licoes,
      licoesConcluidas: concluidas,
      totalLicoes: m.licoes.length,
      todasConcluidas,
      aprovado,
      melhorPercentual: percentuais.length ? Math.max(...percentuais) : null,
      tentativas: doModulo.length,
      bloqueadoAte: espera,
      testeDisponivel: desbloqueado && todasConcluidas && !espera,
      podeAdiantar: podeAdiantarTeste({ desbloqueado, aprovado, todasConcluidas, emEspera: espera !== null }),
      dispensado,
      proximoModuloId: modulos[idx + 1]?.id ?? null,
    });
    anteriorAprovado = desbloqueado && aprovado;
  });

  return estados;
}

/** Regra de "adiantar o teste": módulo liberado, ainda não aprovado, com lições faltando e fora da espera. */
export function podeAdiantarTeste(m: {
  desbloqueado: boolean;
  aprovado: boolean;
  todasConcluidas: boolean;
  emEspera: boolean;
}): boolean {
  return m.desbloqueado && !m.aprovado && !m.todasConcluidas && !m.emEspera;
}

/**
 * As lições deixam o aluno iniciar (ou retomar) uma tentativa do teste? Sim quando todas estão concluídas,
 * quando o módulo já foi aprovado (refazer para treinar, inclusive depois de adiantar) ou quando o aluno pediu
 * para adiantar. Módulo bloqueado e espera são conferidos à parte.
 */
export function licoesPermitemTeste(m: { todasConcluidas: boolean; aprovado: boolean }, adiantar: boolean): boolean {
  return m.todasConcluidas || m.aprovado || adiantar;
}

/** Próxima forma em rodízio, diferente da última quando houver mais de uma. */
export function escolherForma(formas: number[], ultima: number | null): number | null {
  const ordenadas = [...new Set(formas)].sort((a, b) => a - b);
  if (!ordenadas.length) return null;
  if (ultima === null) return ordenadas[0];
  return ordenadas.find((f) => f > ultima) ?? ordenadas[0];
}

/** Resposta "vazia" por tipo: corrigir() a trata como errada e ainda devolve a resposta esperada. */
export function respostaVazia(tipo: string): unknown {
  switch (tipo) {
    case 'mcq':
      return -1;
    case 'sequence':
    case 'cloze':
    case 'word_order':
    case 'match':
      return [];
    default:
      return '';
  }
}

/** Percentual (0–100) a partir das pontuações (0–1), com crédito parcial. */
export function percentualDe(pontuacoes: number[]): number {
  if (!pontuacoes.length) return 0;
  return Math.round((pontuacoes.reduce((a, b) => a + b, 0) / pontuacoes.length) * 100);
}
