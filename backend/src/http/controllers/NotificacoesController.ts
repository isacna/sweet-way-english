// Lembrete diário por notificação (Web Push) — aluno. Contrato em docs/api-curso.md ("Lembrete diário").
import type { Response } from 'express';
import { z } from 'zod';
import { prisma } from '../../database/client.js';
import { env } from '../../config/env.js';
import { HORA_MAXIMA_LEMBRETE, HORA_MINIMA_LEMBRETE } from '../../domain/lembretePush.js';
import { ErroConflito } from '../../services/erros.js';
import { enviarTeste, pushConfigurado, removerInscricao, salvarInscricao } from '../../services/lembretesPush.js';
import type { AuthRequest } from '../../types/index.js';
import { validar } from '../validacao.js';

// Chaves de uma PushSubscription (base64url). Limites folgados, só para não aceitar lixo enorme.
const chave = z.string().min(8).max(256).regex(/^[A-Za-z0-9_-]+=*$/, 'Chave inválida');
const inscricaoSchema = z.object({
  inscricao: z.object({
    endpoint: z.url('Endereço inválido').max(1000),
    keys: z.object({ p256dh: chave, auth: chave }),
  }),
});
const removerSchema = z.object({ endpoint: z.string().min(1).max(1000) });
const MSG_HORA = `Escolha uma hora entre ${HORA_MINIMA_LEMBRETE}h e ${HORA_MAXIMA_LEMBRETE}h`;
const horaSchema = z.object({
  hora: z.number({ error: MSG_HORA }).int(MSG_HORA).min(HORA_MINIMA_LEMBRETE, MSG_HORA).max(HORA_MAXIMA_LEMBRETE, MSG_HORA).nullable(),
});

function exigirPush() {
  if (!pushConfigurado()) throw new ErroConflito('Notificações não estão disponíveis');
}

/** GET /curso/notificacoes — se a escola ligou as notificações, a chave pública e a hora escolhida. */
export async function getNotificacoes(req: AuthRequest, res: Response) {
  const usuarioId = req.user.id;
  const [perfil, aparelhos] = await Promise.all([
    prisma.perfilAprendiz.findUnique({ where: { usuarioId }, select: { lembretePushHora: true } }),
    prisma.inscricaoPush.count({ where: { usuarioId } }),
  ]);
  const disponivel = pushConfigurado();
  res.json({
    disponivel,
    chavePublica: disponivel ? env.VAPID_PUBLIC_KEY : null,
    hora: perfil?.lembretePushHora ?? null,
    aparelhos,
  });
}

/** PUT /curso/notificacoes/inscricao — grava a inscrição deste navegador. */
export async function salvarInscricaoPush(req: AuthRequest, res: Response) {
  exigirPush();
  const { inscricao } = validar(inscricaoSchema, req.body);
  await salvarInscricao(req.user.id, inscricao);
  res.status(204).send();
}

/** DELETE /curso/notificacoes/inscricao — este navegador deixa de receber (desligar ou sair da conta). */
export async function removerInscricaoPush(req: AuthRequest, res: Response) {
  const { endpoint } = validar(removerSchema, req.body);
  await removerInscricao(req.user.id, endpoint);
  res.status(204).send();
}

/** PATCH /curso/notificacoes — `{ hora }` liga (ou muda a hora) e `{ hora: null }` desliga o lembrete diário. */
export async function definirHoraLembrete(req: AuthRequest, res: Response) {
  const { hora } = validar(horaSchema, req.body);
  if (hora !== null) exigirPush();
  const usuarioId = req.user.id;
  await prisma.perfilAprendiz.upsert({
    where: { usuarioId },
    create: { usuarioId, lembretePushHora: hora },
    update: { lembretePushHora: hora },
  });
  res.json({ hora });
}

/** POST /curso/notificacoes/teste — manda uma notificação agora, para o aluno ver se chega. */
export async function testarNotificacao(req: AuthRequest, res: Response) {
  res.json(await enviarTeste(req.user.id));
}
