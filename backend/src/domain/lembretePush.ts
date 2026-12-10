// Regras do lembrete diário por notificação (Web Push). Funções puras: quando mandar e o que dizer.
// O aluno escolhe a hora (fuso de Brasília). O lembrete sai uma vez por dia, a partir dessa hora, e só se ele ainda
// não estudou no dia. Fica separado do lembrete por e-mail (domain/lembretes.ts), que tem outra regra e outra marca.

import { diaLocal, ofensivaVigente } from './progresso.js';

const FUSO = 'America/Sao_Paulo';

/** Horas que o aluno pode escolher (inclusive). */
export const HORA_MINIMA_LEMBRETE = 6;
export const HORA_MAXIMA_LEMBRETE = 23;
export const HORA_PADRAO_LEMBRETE = 19;
/**
 * Se o servidor ficou fora do ar na hora escolhida, ainda manda até esta quantidade de horas depois. Mais tarde que
 * isso, o aviso perde o sentido (um lembrete das 8h chegando às 20h) e o dia fica sem.
 */
export const ATRASO_MAXIMO_HORAS = 3;

export interface PerfilLembretePush {
  papel: string;
  lembretePushHora: number | null;
  ultimoLembretePushEm: Date | null;
  ultimoEstudoEm: Date | null;
  ofensivaAtual: number;
}

/** Hora cheia (0–23) de `agora` em Brasília. */
export function horaLocal(agora: Date): number {
  const h = new Intl.DateTimeFormat('en-GB', { timeZone: FUSO, hour: '2-digit', hourCycle: 'h23' }).format(agora);
  return Number(h);
}

export function horaValida(hora: number): boolean {
  return Number.isInteger(hora) && hora >= HORA_MINIMA_LEMBRETE && hora <= HORA_MAXIMA_LEMBRETE;
}

/** Este perfil deve receber o lembrete agora? */
export function lembretePushDevido(perfil: PerfilLembretePush, agora = new Date()): boolean {
  if (perfil.papel !== 'aluno' || perfil.lembretePushHora === null) return false;
  const hoje = diaLocal(agora);
  if (perfil.ultimoLembretePushEm && diaLocal(perfil.ultimoLembretePushEm) === hoje) return false;
  if (perfil.ultimoEstudoEm && diaLocal(perfil.ultimoEstudoEm) === hoje) return false;
  const atraso = horaLocal(agora) - perfil.lembretePushHora;
  return atraso >= 0 && atraso <= ATRASO_MAXIMO_HORAS;
}

export interface MensagemPush {
  titulo: string;
  corpo: string;
  /** Página aberta ao tocar na notificação. */
  url: string;
}

/** O texto do lembrete: fala da ofensiva quando ela está em jogo, convida para a primeira lição quem nunca estudou. */
export function mensagemLembretePush(
  perfil: Pick<PerfilLembretePush, 'ultimoEstudoEm' | 'ofensivaAtual'>,
  agora = new Date(),
): MensagemPush {
  const url = '/aluno/curso';
  if (!perfil.ultimoEstudoEm) {
    return {
      titulo: 'Sua primeira lição está esperando',
      corpo: 'Dez minutos hoje e você já sai dizendo as primeiras frases em inglês.',
      url,
    };
  }
  const ofensiva = ofensivaVigente(perfil, agora);
  if (ofensiva >= 2) {
    return {
      titulo: `🔥 ${ofensiva} dias seguidos`,
      corpo: 'Estude hoje para não perder a sua ofensiva. Uma revisão curta já conta.',
      url,
    };
  }
  return {
    titulo: 'Hora do inglês',
    corpo: 'Que tal uma lição ou uma revisão rápida agora? Dez minutos já fazem diferença.',
    url,
  };
}

/**
 * Serviços de push aceitos (o navegador escolhe o serviço; o servidor só faz POST para estes). Evita que um cliente
 * cadastre um endereço qualquer e faça o servidor mandar requisições para ele.
 */
const HOSTS_PUSH = [
  /^fcm\.googleapis\.com$/, // Chrome, Edge no Android, Samsung Internet
  /^android\.googleapis\.com$/,
  /^updates\.push\.services\.mozilla\.com$/, // Firefox
  /^web\.push\.apple\.com$/, // Safari (iPhone com o app instalado e Mac)
  /^[a-z0-9-]+\.notify\.windows\.com$/, // Edge no Windows
];

export function endpointPushPermitido(endpoint: string): boolean {
  try {
    const u = new URL(endpoint);
    return u.protocol === 'https:' && !u.port && HOSTS_PUSH.some((h) => h.test(u.hostname));
  } catch {
    return false;
  }
}
