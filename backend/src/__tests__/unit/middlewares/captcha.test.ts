import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import type { NextFunction, Request, Response } from 'express';

const chaves = vi.hoisted(() => ({
  TURNSTILE_SITE_KEY: 'site' as string | undefined,
  TURNSTILE_SECRET_KEY: 'secreta' as string | undefined,
}));
vi.mock('../../../config/env.js', async (original) => {
  const { env } = await original<typeof import('../../../config/env.js')>();
  return {
    env: new Proxy(env, {
      get: (alvo, prop) => (prop in chaves ? chaves[prop as keyof typeof chaves] : alvo[prop as keyof typeof alvo]),
    }),
  };
});

import { exigirCaptcha, MSG_CAPTCHA } from '../../../http/middlewares/captcha.js';

const fetchMock = vi.fn();

function chamar(body: object) {
  const req = { body, ip: '203.0.113.7' } as unknown as Request;
  const res = { status: vi.fn().mockReturnThis(), json: vi.fn().mockReturnThis() } as unknown as Response & {
    status: ReturnType<typeof vi.fn>;
    json: ReturnType<typeof vi.fn>;
  };
  return new Promise<{ next: NextFunction; res: typeof res }>((resolver) => {
    const next = vi.fn(() => resolver({ next, res })) as unknown as NextFunction;
    (res.json as ReturnType<typeof vi.fn>).mockImplementation(() => {
      resolver({ next, res });
      return res;
    });
    exigirCaptcha(req, res, next);
  });
}

describe('exigirCaptcha (Cloudflare Turnstile)', () => {
  beforeEach(() => {
    chaves.TURNSTILE_SITE_KEY = 'site';
    chaves.TURNSTILE_SECRET_KEY = 'secreta';
    fetchMock.mockReset();
    vi.stubGlobal('fetch', fetchMock);
  });
  afterEach(() => vi.unstubAllGlobals());

  it('lets the request through when Cloudflare accepts the token (sending secret, token and IP)', async () => {
    fetchMock.mockResolvedValue({ json: async () => ({ success: true }) });
    const { next } = await chamar({ email: 'a@b.com', captcha: 'tok' });
    expect(next).toHaveBeenCalled();
    const corpo = fetchMock.mock.calls[0][1].body as URLSearchParams;
    expect(Object.fromEntries(corpo)).toEqual({ secret: 'secreta', response: 'tok', remoteip: '203.0.113.7' });
  });

  it('refuses with 400 when the token is missing or rejected', async () => {
    const semToken = await chamar({ email: 'a@b.com' });
    expect(semToken.res.status).toHaveBeenCalledWith(400);
    expect(semToken.res.json).toHaveBeenCalledWith({ error: MSG_CAPTCHA });
    expect(fetchMock).not.toHaveBeenCalled();

    fetchMock.mockResolvedValue({ json: async () => ({ success: false, 'error-codes': ['invalid-input-response'] }) });
    const recusado = await chamar({ captcha: 'falso' });
    expect(recusado.res.status).toHaveBeenCalledWith(400);
    expect(recusado.next).not.toHaveBeenCalled();
  });

  it('fails closed (503) when Cloudflare cannot be reached', async () => {
    fetchMock.mockRejectedValue(new Error('timeout'));
    const { res, next } = await chamar({ captcha: 'tok' });
    expect(res.status).toHaveBeenCalledWith(503);
    expect(next).not.toHaveBeenCalled();
  });

  it('is off without the keys (development and tests)', async () => {
    chaves.TURNSTILE_SECRET_KEY = undefined;
    const { next } = await chamar({});
    expect(next).toHaveBeenCalled();
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
