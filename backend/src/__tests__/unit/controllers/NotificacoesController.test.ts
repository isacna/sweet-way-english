import { describe, it, expect, vi, beforeEach } from 'vitest';

const prismaMock = vi.hoisted(() => ({
  perfilAprendiz: { findUnique: vi.fn(), findMany: vi.fn(), upsert: vi.fn(), updateMany: vi.fn() },
  inscricaoPush: { count: vi.fn(), findMany: vi.fn(), upsert: vi.fn(), deleteMany: vi.fn() },
}));
const webpushMock = vi.hoisted(() => ({ setVapidDetails: vi.fn(), sendNotification: vi.fn() }));
// As chaves VAPID mudam por teste (com e sem notificações configuradas)
const chaves = vi.hoisted(() => ({
  VAPID_PUBLIC_KEY: 'chave-publica' as string | undefined,
  VAPID_PRIVATE_KEY: 'chave-privada' as string | undefined,
}));

vi.mock('../../../database/client.js', () => ({ prisma: prismaMock }));
vi.mock('web-push', () => ({ default: webpushMock }));
vi.mock('../../../config/env.js', async (original) => {
  const { env } = await original<typeof import('../../../config/env.js')>();
  return {
    env: new Proxy(env, {
      get: (alvo, prop) => (prop in chaves ? chaves[prop as keyof typeof chaves] : alvo[prop as keyof typeof alvo]),
    }),
  };
});

import {
  definirHoraLembrete,
  getNotificacoes,
  removerInscricaoPush,
  salvarInscricaoPush,
  testarNotificacao,
} from '../../../http/controllers/NotificacoesController.js';
import { assuntoVapid, enviarLembretesPush } from '../../../services/lembretesPush.js';
import { executar, mockRes, studentReq } from '../../helpers/mockReqRes.js';

const inscricao = {
  endpoint: 'https://fcm.googleapis.com/fcm/send/abc123',
  keys: {
    p256dh: 'BNcRdreALRFXTkOOUHK1EtK2wtaz5Ry4YfYCA_0QTpQtUbVlUls0VJXg7A8u-Ts1XbjhazAkj7I99e8QcYP7DkM',
    auth: 'tBHItJI5svbpez7KI4CCXg',
  },
};

describe('NotificacoesController', () => {
  let res: ReturnType<typeof mockRes>;
  beforeEach(() => {
    vi.resetAllMocks();
    chaves.VAPID_PUBLIC_KEY = 'chave-publica';
    chaves.VAPID_PRIVATE_KEY = 'chave-privada';
    res = mockRes();
  });

  it('GET returns the public key and the chosen hour', async () => {
    prismaMock.perfilAprendiz.findUnique.mockResolvedValue({ lembretePushHora: 19 });
    prismaMock.inscricaoPush.count.mockResolvedValue(2);
    await executar(getNotificacoes, studentReq(), res);
    expect(res.json).toHaveBeenCalledWith({ disponivel: true, chavePublica: 'chave-publica', hora: 19, aparelhos: 2 });
  });

  it('GET says unavailable (and hides the key) without the VAPID keys', async () => {
    chaves.VAPID_PRIVATE_KEY = undefined;
    prismaMock.perfilAprendiz.findUnique.mockResolvedValue(null);
    prismaMock.inscricaoPush.count.mockResolvedValue(0);
    await executar(getNotificacoes, studentReq(), res);
    expect(res.json).toHaveBeenCalledWith({ disponivel: false, chavePublica: null, hora: null, aparelhos: 0 });
  });

  it('saves the subscription and hands it over to the current student', async () => {
    await executar(salvarInscricaoPush, studentReq({ body: { inscricao } }), res);
    expect(res.status).toHaveBeenCalledWith(204);
    const args = prismaMock.inscricaoPush.upsert.mock.calls[0][0];
    expect(args.where).toEqual({ endpoint: inscricao.endpoint });
    expect(args.update.usuarioId).toBe(args.create.usuarioId);
  });

  it('refuses a subscription to an unknown push service', async () => {
    const req = studentReq({ body: { inscricao: { ...inscricao, endpoint: 'https://example.com/push' } } });
    await executar(salvarInscricaoPush, req, res);
    expect(res.status).toHaveBeenCalledWith(400);
    expect(prismaMock.inscricaoPush.upsert).not.toHaveBeenCalled();
  });

  it('refuses to subscribe when notifications are off', async () => {
    chaves.VAPID_PUBLIC_KEY = undefined;
    await executar(salvarInscricaoPush, studentReq({ body: { inscricao } }), res);
    expect(res.status).toHaveBeenCalledWith(409);
  });

  it('removes only this student subscription', async () => {
    const req = studentReq({ body: { endpoint: inscricao.endpoint } });
    await executar(removerInscricaoPush, req, res);
    expect(prismaMock.inscricaoPush.deleteMany).toHaveBeenCalledWith({
      where: { usuarioId: req.user.id, endpoint: inscricao.endpoint },
    });
  });

  it('sets and clears the reminder hour, refusing hours outside 6–23', async () => {
    await executar(definirHoraLembrete, studentReq({ body: { hora: 20 } }), res);
    expect(prismaMock.perfilAprendiz.upsert.mock.calls[0][0].update).toEqual({ lembretePushHora: 20 });

    await executar(definirHoraLembrete, studentReq({ body: { hora: null } }), res);
    expect(prismaMock.perfilAprendiz.upsert.mock.calls[1][0].update).toEqual({ lembretePushHora: null });

    const ruim = mockRes();
    await executar(definirHoraLembrete, studentReq({ body: { hora: 3 } }), ruim);
    expect(ruim.status).toHaveBeenCalledWith(400);
  });

  it('test notification needs a subscribed device', async () => {
    prismaMock.inscricaoPush.findMany.mockResolvedValue([]);
    await executar(testarNotificacao, studentReq(), res);
    expect(res.status).toHaveBeenCalledWith(409);
  });

  it('test notification is delivered and a gone subscription (410) is deleted', async () => {
    prismaMock.inscricaoPush.findMany.mockResolvedValue([
      { id: 1, endpoint: inscricao.endpoint, p256dh: 'a', auth: 'b' },
      { id: 2, endpoint: 'https://fcm.googleapis.com/fcm/send/velho', p256dh: 'c', auth: 'd' },
    ]);
    prismaMock.inscricaoPush.deleteMany.mockResolvedValue({ count: 1 });
    webpushMock.sendNotification
      .mockResolvedValueOnce({})
      .mockRejectedValueOnce(Object.assign(new Error('gone'), { statusCode: 410 }));
    await executar(testarNotificacao, studentReq(), res);
    expect(res.json).toHaveBeenCalledWith({ entregues: 1, falhas: 0 });
    expect(prismaMock.inscricaoPush.deleteMany).toHaveBeenCalledWith({ where: { id: 2 } });
  });
});

describe('assuntoVapid', () => {
  it('never uses an http address (the push services refuse it)', () => {
    // Nos testes FRONTEND_URL é http://localhost:3000
    expect(assuntoVapid()).toMatch(/^(https:|mailto:)/);
  });
});

describe('enviarLembretesPush', () => {
  // 19:05 em Brasília
  const agora = new Date('2026-12-10T22:05:00Z');
  const perfil = (o: object = {}) => ({
    id: 7,
    usuarioId: 70,
    lembretePushHora: 19,
    ultimoLembretePushEm: null,
    ultimoEstudoEm: new Date('2026-12-09T23:00:00Z'),
    ofensivaAtual: 3,
    usuario: { papel: 'aluno', inscricoesPush: [{ id: 1, endpoint: inscricao.endpoint, p256dh: 'a', auth: 'b' }] },
    ...o,
  });

  beforeEach(() => {
    vi.resetAllMocks();
    chaves.VAPID_PUBLIC_KEY = 'chave-publica';
    chaves.VAPID_PRIVATE_KEY = 'chave-privada';
  });

  it('reserves the profile, then sends the streak message', async () => {
    prismaMock.perfilAprendiz.findMany.mockResolvedValue([perfil()]);
    prismaMock.perfilAprendiz.updateMany.mockResolvedValue({ count: 1 });
    webpushMock.sendNotification.mockResolvedValue({});
    const r = await enviarLembretesPush(agora);
    expect(r).toEqual({ candidatos: 1, enviados: 1, falhas: 0 });
    expect(prismaMock.perfilAprendiz.updateMany.mock.calls[0][0]).toMatchObject({
      where: { id: 7, ultimoLembretePushEm: null },
      data: { ultimoLembretePushEm: agora },
    });
    expect(JSON.parse(webpushMock.sendNotification.mock.calls[0][1]).titulo).toContain('3 dias seguidos');
  });

  it('does not send twice when another process took the profile', async () => {
    prismaMock.perfilAprendiz.findMany.mockResolvedValue([perfil()]);
    prismaMock.perfilAprendiz.updateMany.mockResolvedValue({ count: 0 });
    const r = await enviarLembretesPush(agora);
    expect(r.enviados).toBe(0);
    expect(webpushMock.sendNotification).not.toHaveBeenCalled();
  });

  it('undoes the mark when the push service fails, so the next round retries', async () => {
    prismaMock.perfilAprendiz.findMany.mockResolvedValue([perfil()]);
    prismaMock.perfilAprendiz.updateMany.mockResolvedValue({ count: 1 });
    webpushMock.sendNotification.mockRejectedValue(Object.assign(new Error('erro'), { statusCode: 500 }));
    const r = await enviarLembretesPush(agora);
    expect(r).toEqual({ candidatos: 1, enviados: 0, falhas: 1 });
    expect(prismaMock.perfilAprendiz.updateMany.mock.calls[1][0]).toEqual({
      where: { id: 7, ultimoLembretePushEm: agora },
      data: { ultimoLembretePushEm: null },
    });
  });

  it('skips a student who already studied today', async () => {
    prismaMock.perfilAprendiz.findMany.mockResolvedValue([perfil({ ultimoEstudoEm: new Date('2026-12-10T12:00:00Z') })]);
    const r = await enviarLembretesPush(agora);
    expect(r.enviados).toBe(0);
    expect(prismaMock.perfilAprendiz.updateMany).not.toHaveBeenCalled();
  });

  it('stamps nobody when the VAPID keys are invalid', async () => {
    chaves.VAPID_PUBLIC_KEY = 'chave-cortada-ao-colar';
    webpushMock.setVapidDetails.mockImplementation(() => {
      throw new Error('Vapid public key should be 65 bytes long when decoded.');
    });
    prismaMock.perfilAprendiz.findMany.mockResolvedValue([perfil()]);
    await expect(enviarLembretesPush(agora)).rejects.toThrow(/65 bytes/);
    expect(prismaMock.perfilAprendiz.updateMany).not.toHaveBeenCalled();
  });

  it('does nothing without the VAPID keys', async () => {
    chaves.VAPID_PUBLIC_KEY = undefined;
    expect(await enviarLembretesPush(agora)).toEqual({ candidatos: 0, enviados: 0, falhas: 0 });
    expect(prismaMock.perfilAprendiz.findMany).not.toHaveBeenCalled();
  });
});
