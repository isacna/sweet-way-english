import { describe, it, expect, vi, beforeEach } from 'vitest';

const prismaMock = vi.hoisted(() => ({
  usuario: { update: vi.fn(), create: vi.fn() },
  configuracaoApp: { upsert: vi.fn() },
}));
vi.mock('../../../database/client.js', () => ({ prisma: prismaMock }));
vi.mock('bcryptjs', () => ({ default: { hash: vi.fn().mockResolvedValue('hashed') } }));

import { updateProfessorMe, createProfessorAdmin, updateProfessorAdmin, updateConfig } from '../../../http/controllers/ConfigController.js';
import { mockReq, mockRes, executar } from '../../helpers/mockReqRes.js';

const professor = (overrides: object = {}) =>
  mockReq({ user: { id: 1, email: 'p@t.com', role: 'professor', admin: true }, ...overrides });

describe('ConfigController password and email rules', () => {
  let res: any;
  beforeEach(() => {
    vi.resetAllMocks();
    res = mockRes();
  });

  it('rejects a short password when the professor edits their profile', async () => {
    await executar(updateProfessorMe, professor({ body: { senha: '123' } }), res);
    expect(res.status).toHaveBeenCalledWith(400);
    expect(res.json.mock.calls[0][0].error).toMatch(/pelo menos 8/);
    expect(prismaMock.usuario.update).not.toHaveBeenCalled();
  });

  it('rejects a short password when the admin creates a professor', async () => {
    await executar(createProfessorAdmin, professor({ body: { nome: 'Bia', email: 'b@t.com', senha: '12345' } }), res);
    expect(res.status).toHaveBeenCalledWith(400);
    expect(prismaMock.usuario.create).not.toHaveBeenCalled();
  });

  it('rejects a short password when the admin edits a professor', async () => {
    await executar(updateProfessorAdmin, professor({ params: { id: '2' }, body: { senha: 'abc' } }), res);
    expect(res.status).toHaveBeenCalledWith(400);
    expect(prismaMock.usuario.update).not.toHaveBeenCalled();
  });

  it('stores the email in lowercase', async () => {
    prismaMock.usuario.create.mockResolvedValue({ id: 3 });
    await executar(createProfessorAdmin, professor({ body: { nome: 'Bia', email: ' Bia@Escola.COM ', senha: 'senha123' } }), res);
    expect(prismaMock.usuario.create.mock.calls[0][0].data.email).toBe('bia@escola.com');
  });

  it('bumps versaoToken when an admin changes a professor password', async () => {
    prismaMock.usuario.update.mockResolvedValue({ id: 2 });
    await executar(updateProfessorAdmin, professor({ params: { id: '2' }, body: { senha: 'nova1234' } }), res);
    expect(prismaMock.usuario.update.mock.calls[0][0].data.versaoToken).toEqual({ increment: 1 });
  });

  it('does not bump versaoToken when only the name changes', async () => {
    prismaMock.usuario.update.mockResolvedValue({ id: 2 });
    await executar(updateProfessorAdmin, professor({ params: { id: '2' }, body: { nome: 'Bia' } }), res);
    expect(prismaMock.usuario.update.mock.calls[0][0].data.versaoToken).toBeUndefined();
  });

  it('changing your own password bumps versaoToken and renews this session cookie', async () => {
    prismaMock.usuario.update.mockResolvedValue({
      id: 1, nome: 'Paula', email: 'p@t.com', criadoEm: new Date(0), papel: 'professor', admin: true, versaoToken: 5,
    });
    await executar(updateProfessorMe, professor({ body: { senha: 'nova1234' } }), res);
    expect(prismaMock.usuario.update.mock.calls[0][0].data.versaoToken).toEqual({ increment: 1 });
    expect(res.cookie).toHaveBeenCalledWith('sw_sessao', expect.any(String), expect.objectContaining({ httpOnly: true }));
    expect(res.json).toHaveBeenCalledWith({ id: 1, nome: 'Paula', email: 'p@t.com', criadoEm: new Date(0) });
  });
});

describe('ConfigController public signup switch', () => {
  let res: any;
  beforeEach(() => {
    vi.resetAllMocks();
    res = mockRes();
  });

  it('closes the signup and returns the public settings', async () => {
    prismaMock.configuracaoApp.upsert.mockResolvedValue({ id: 1, logoCaminho: null, cadastroAberto: false, atualizadoEm: new Date() });
    await executar(updateConfig, professor({ body: { cadastroAberto: false } }), res);
    expect(prismaMock.configuracaoApp.upsert.mock.calls[0][0].update).toEqual({ cadastroAberto: false });
    expect(res.json).toHaveBeenCalledWith({ logoUrl: null, cadastroAberto: false });
  });

  it('rejects a body without a boolean', async () => {
    await executar(updateConfig, professor({ body: { cadastroAberto: 'nao' } }), res);
    expect(res.status).toHaveBeenCalledWith(400);
    expect(prismaMock.configuracaoApp.upsert).not.toHaveBeenCalled();
  });
});

describe('ConfigController admin flag', () => {
  let res: any;
  beforeEach(() => {
    vi.resetAllMocks();
    res = mockRes();
  });

  it('an admin can make another professor admin (and only that field)', async () => {
    prismaMock.usuario.update.mockResolvedValue({ id: 2, admin: true });
    await executar(updateProfessorAdmin, professor({ params: { id: '2' }, body: { admin: true } }), res);
    expect(prismaMock.usuario.update.mock.calls[0][0].data).toEqual({ admin: true });
  });

  it('cannot change their own admin (there is always one admin left)', async () => {
    await executar(updateProfessorAdmin, professor({ params: { id: '1' }, body: { admin: false } }), res);
    expect(res.status).toHaveBeenCalledWith(400);
    expect(prismaMock.usuario.update).not.toHaveBeenCalled();
  });

  it('PATCH /professor/me ignores admin (no self-promotion)', async () => {
    prismaMock.usuario.update.mockResolvedValue({ id: 1, nome: 'Bia', papel: 'professor', admin: false, versaoToken: 0 });
    await executar(updateProfessorMe, professor({ body: { nome: 'Bia', admin: true } }), res);
    expect(prismaMock.usuario.update.mock.calls[0][0].data).toEqual({ nome: 'Bia' });
  });

  it('rejects a non-boolean admin', async () => {
    await executar(updateProfessorAdmin, professor({ params: { id: '2' }, body: { admin: 'sim' } }), res);
    expect(res.status).toHaveBeenCalledWith(400);
  });
});
