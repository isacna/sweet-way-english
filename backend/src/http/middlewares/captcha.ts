// Captcha (Cloudflare Turnstile) contra robôs no login, no cadastro e no "esqueci a senha".
// O navegador resolve o desafio (quase sempre invisível) e manda o token em `captcha`; aqui o token é conferido
// com a Cloudflare antes de o controller rodar. Sem as chaves TURNSTILE_* (dev, testes), não exige nada.
import type { NextFunction, Request, Response } from 'express';
import { env } from '../../config/env.js';
import { logger } from '../../config/logger.js';

const URL_VERIFICAR = 'https://challenges.cloudflare.com/turnstile/v0/siteverify';
export const MSG_CAPTCHA = 'Confirme que você não é um robô e tente de novo.';

export function captchaLigado(): boolean {
  return Boolean(env.TURNSTILE_SECRET_KEY?.trim() && env.TURNSTILE_SITE_KEY?.trim());
}

/** Pergunta à Cloudflare se o token vale. Cada token serve uma vez só e vence em 5 minutos. */
export async function verificarCaptcha(token: string, ip: string | undefined): Promise<boolean> {
  const corpo = new URLSearchParams({ secret: env.TURNSTILE_SECRET_KEY!.trim(), response: token });
  if (ip) corpo.set('remoteip', ip);
  const res = await fetch(URL_VERIFICAR, { method: 'POST', body: corpo, signal: AbortSignal.timeout(8000) });
  const dados = (await res.json()) as { success?: boolean; 'error-codes'?: string[] };
  if (!dados.success) logger.info({ erros: dados['error-codes'] }, 'Captcha recusado');
  return dados.success === true;
}

export function exigirCaptcha(req: Request, res: Response, next: NextFunction) {
  if (!captchaLigado()) return next();
  const token = typeof req.body?.captcha === 'string' ? req.body.captcha.trim() : '';
  if (!token || token.length > 2048) {
    res.status(400).json({ error: MSG_CAPTCHA });
    return;
  }
  verificarCaptcha(token, req.ip)
    .then((ok) => (ok ? next() : res.status(400).json({ error: MSG_CAPTCHA })))
    .catch((err) => {
      // Cloudflare fora do ar ou lenta: recusa (sem captcha, o login ficaria aberto a robôs), com aviso claro
      logger.warn({ err }, 'Não foi possível conferir o captcha');
      res.status(503).json({ error: 'Não foi possível conferir o captcha agora. Tente de novo em instantes.' });
    });
}
