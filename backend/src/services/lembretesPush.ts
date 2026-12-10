// Lembrete diário por notificação (Web Push). As regras estão em domain/lembretePush.ts; aqui ficam as inscrições
// dos aparelhos, o envio pelo serviço de push do navegador e o agendador que roda dentro do servidor.
import webpush from 'web-push';
import { prisma } from '../database/client.js';
import { env } from '../config/env.js';
import { logger } from '../config/logger.js';
import {
  ATRASO_MAXIMO_HORAS,
  endpointPushPermitido,
  horaLocal,
  lembretePushDevido,
  mensagemLembretePush,
  type MensagemPush,
} from '../domain/lembretePush.js';
import { ErroConflito, ErroValidacao } from './erros.js';

/** As notificações só existem com o par de chaves VAPID configurado. */
export function pushConfigurado(): boolean {
  return Boolean(env.VAPID_PUBLIC_KEY?.trim() && env.VAPID_PRIVATE_KEY?.trim());
}

/**
 * Contato do remetente que os serviços de push exigem: só aceitam `mailto:` ou `https:` (o web-push recusa `http:`).
 * Sem VAPID_SUBJECT, usa o FRONTEND_URL quando é https; em desenvolvimento (http://localhost) cai no site público.
 */
export function assuntoVapid(): string {
  const definido = env.VAPID_SUBJECT?.trim();
  if (definido) return definido;
  return env.frontendUrl.startsWith('https://') ? env.frontendUrl : 'https://sweetwayenglish.com.br';
}

/** Chaves já passadas ao web-push (refaz se mudarem). */
let chavesAplicadas = '';
/**
 * Passa as chaves ao web-push. Lança erro se forem inválidas (chave cortada ao colar, por exemplo): por isso é chamada
 * antes de qualquer marca de envio, senão o aluno ficaria marcado como lembrado sem ter recebido nada.
 */
function prepararWebPush() {
  const assunto = assuntoVapid();
  const publica = env.VAPID_PUBLIC_KEY!.trim();
  const privada = env.VAPID_PRIVATE_KEY!.trim();
  const id = `${assunto}|${publica}|${privada}`;
  if (chavesAplicadas === id) return;
  webpush.setVapidDetails(assunto, publica, privada);
  chavesAplicadas = id;
}

// ─── Inscrições ─────────────────────────────────────────────────────────────

export interface DadosInscricao {
  endpoint: string;
  keys: { p256dh: string; auth: string };
}

/**
 * Grava (ou passa para este usuário) a inscrição do navegador. O `endpoint` identifica o navegador: se outra pessoa
 * já tinha ativado nele, a inscrição muda de dono, para ninguém receber o lembrete de outro aluno.
 */
export async function salvarInscricao(usuarioId: number, dados: DadosInscricao) {
  if (!endpointPushPermitido(dados.endpoint)) throw new ErroValidacao('Serviço de notificação não reconhecido');
  const valores = { usuarioId, p256dh: dados.keys.p256dh, auth: dados.keys.auth };
  await prisma.inscricaoPush.upsert({
    where: { endpoint: dados.endpoint },
    create: { endpoint: dados.endpoint, ...valores },
    update: valores,
  });
}

/** Apaga a inscrição deste navegador (só se for deste usuário). */
export async function removerInscricao(usuarioId: number, endpoint: string) {
  await prisma.inscricaoPush.deleteMany({ where: { usuarioId, endpoint } });
}

// ─── Envio ──────────────────────────────────────────────────────────────────

/** Validade da mensagem no serviço de push: aparelho desligado por mais que isso não recebe o lembrete atrasado. */
const VALIDADE_S = ATRASO_MAXIMO_HORAS * 60 * 60;

interface Inscricao {
  id: number;
  endpoint: string;
  p256dh: string;
  auth: string;
}

/** Manda para todos os aparelhos; apaga os que o serviço diz que não existem mais. */
async function enviarParaAparelhos(
  inscricoes: Inscricao[],
  mensagem: MensagemPush,
): Promise<{ entregues: number; falhas: number }> {
  prepararWebPush();
  const payload = JSON.stringify(mensagem);
  let entregues = 0;
  let falhas = 0;
  await Promise.all(
    inscricoes.map(async (i) => {
      try {
        await webpush.sendNotification({ endpoint: i.endpoint, keys: { p256dh: i.p256dh, auth: i.auth } }, payload, {
          TTL: VALIDADE_S,
          urgency: 'normal',
        });
        entregues++;
      } catch (err) {
        const status = (err as { statusCode?: number }).statusCode;
        if (status === 404 || status === 410) {
          // Permissão revogada, app desinstalado ou inscrição vencida: não adianta tentar de novo
          await prisma.inscricaoPush.deleteMany({ where: { id: i.id } }).catch(() => {});
        } else {
          falhas++;
          logger.warn({ status, inscricaoId: i.id }, 'Falha ao enviar notificação');
        }
      }
    }),
  );
  return { entregues, falhas };
}

/** Notificação de teste, pedida pelo próprio aluno no painel. */
export async function enviarTeste(usuarioId: number) {
  if (!pushConfigurado()) throw new ErroConflito('Notificações não estão disponíveis');
  const inscricoes = await prisma.inscricaoPush.findMany({ where: { usuarioId } });
  if (inscricoes.length === 0) throw new ErroConflito('Ative as notificações neste aparelho primeiro');
  return enviarParaAparelhos(inscricoes, {
    titulo: 'Tudo certo! 🎉',
    corpo: 'É assim que o seu lembrete diário vai aparecer.',
    url: '/aluno',
  });
}

export interface ResultadoLembretesPush {
  candidatos: number;
  enviados: number;
  falhas: number;
}

/**
 * Manda os lembretes devidos agora. Pode rodar a qualquer momento e em mais de um processo: cada perfil é reservado
 * gravando `ultimoLembretePushEm` com um update condicional antes do envio; se nenhum aparelho receber por erro do
 * serviço, a marca é desfeita e a próxima rodada tenta de novo.
 */
export async function enviarLembretesPush(agora = new Date()): Promise<ResultadoLembretesPush> {
  const resultado: ResultadoLembretesPush = { candidatos: 0, enviados: 0, falhas: 0 };
  if (!pushConfigurado()) return resultado;
  prepararWebPush();

  // Corte no banco: hora já chegou (ou passou há pouco) e há aparelho inscrito; o resto decide lembretePushDevido
  const hora = horaLocal(agora);
  const perfis = await prisma.perfilAprendiz.findMany({
    where: {
      lembretePushHora: { lte: hora, gte: hora - ATRASO_MAXIMO_HORAS },
      usuario: { papel: 'aluno', inscricoesPush: { some: {} } },
    },
    select: {
      id: true,
      usuarioId: true,
      lembretePushHora: true,
      ultimoLembretePushEm: true,
      ultimoEstudoEm: true,
      ofensivaAtual: true,
      usuario: {
        select: { papel: true, inscricoesPush: { select: { id: true, endpoint: true, p256dh: true, auth: true } } },
      },
    },
    orderBy: { id: 'asc' },
  });
  resultado.candidatos = perfis.length;

  for (const perfil of perfis) {
    if (!lembretePushDevido({ ...perfil, papel: perfil.usuario.papel }, agora)) continue;

    const reserva = await prisma.perfilAprendiz.updateMany({
      where: { id: perfil.id, ultimoLembretePushEm: perfil.ultimoLembretePushEm, lembretePushHora: { not: null } },
      data: { ultimoLembretePushEm: agora },
    });
    if (reserva.count !== 1) continue;

    const { entregues, falhas } = await enviarParaAparelhos(
      perfil.usuario.inscricoesPush,
      mensagemLembretePush(perfil, agora),
    );
    if (entregues > 0) {
      resultado.enviados++;
    } else if (falhas > 0) {
      resultado.falhas++;
      await prisma.perfilAprendiz
        .updateMany({
          where: { id: perfil.id, ultimoLembretePushEm: agora },
          data: { ultimoLembretePushEm: perfil.ultimoLembretePushEm },
        })
        .catch((err) => logger.error({ err, usuarioId: perfil.usuarioId }, 'Falha ao desfazer a marca do lembrete'));
    }
  }
  return resultado;
}

// ─── Agendador ──────────────────────────────────────────────────────────────

/** De quanto em quanto tempo o servidor confere quem chegou à hora do lembrete. */
export const INTERVALO_AGENDADOR_MS = 5 * 60 * 1000;

/**
 * Roda `enviarLembretesPush` periodicamente dentro do servidor (no Vertra não há cron). Desligado sem as chaves VAPID
 * ou com LEMBRETES_PUSH_AGENDADOR=0. Devolve a função que para o agendador.
 */
export function iniciarAgendadorLembretes(): () => void {
  if (!pushConfigurado() || env.LEMBRETES_PUSH_AGENDADOR === '0') return () => {};
  let rodando = false;
  const rodar = async () => {
    if (rodando) return;
    rodando = true;
    try {
      const r = await enviarLembretesPush();
      if (r.enviados || r.falhas) logger.info(r, 'Lembretes diários por notificação');
    } catch (err) {
      logger.error({ err }, 'Falha na rodada dos lembretes por notificação');
    } finally {
      rodando = false;
    }
  };
  const timer = setInterval(rodar, INTERVALO_AGENDADOR_MS);
  timer.unref();
  logger.info('Agendador do lembrete diário por notificação ligado');
  return () => clearInterval(timer);
}
