import { describe, it, expect, vi, beforeEach } from 'vitest';

const prismaMock = vi.hoisted(() => ({
  turma: { findFirst: vi.fn() },
  matricula: { findFirst: vi.fn(), findMany: vi.fn(), create: vi.fn(), deleteMany: vi.fn() },
  usuario: { create: vi.fn(), update: vi.fn(), delete: vi.fn() },
  submissao: { findMany: vi.fn(), deleteMany: vi.fn() },
  feedback: { deleteMany: vi.fn() },
  arquivo: { findMany: vi.fn(), deleteMany: vi.fn() },
  $transaction: vi.fn(),
}));
const disco = vi.hoisted(() => ({ gravarNoDisco: vi.fn(), removerDoDisco: vi.fn() }));
vi.mock('../../../storage/arquivos.js', async (original) => ({
  ...(await original<typeof import('../../../storage/arquivos.js')>()),
  ...disco,
}));

vi.mock('../../../database/client.js', () => ({ prisma: prismaMock }));
vi.mock('bcryptjs', () => ({
  default: { hash: vi.fn().mockResolvedValue('hashed') },
}));

import bcrypt from 'bcryptjs';
import { listStudents, createStudent, updateStudent, deleteStudent } from '../../../http/controllers/StudentController.js';
import { mockRes, mockReq, studentReq, executar } from '../../helpers/mockReqRes.js';

const professorReq = (overrides = {}) => mockReq(overrides);

describe('StudentController', () => {
  let res: any;

  beforeEach(() => {
    res = mockRes();
    vi.clearAllMocks();
  });

  // ── listStudents ──────────────────────────────────────────────────────────
  describe('listStudents', () => {
    it('returns sorted list of students with their classes', async () => {
      const matriculaMock = {
        aluno: { id: 2, nome: 'Carlos', email: 'c@t.com', criadoEm: new Date() },
        turma: { id: 1, nome: 'A1' },
      };
      prismaMock.matricula.findMany.mockResolvedValue([matriculaMock]);

      await executar(listStudents, professorReq(), res);

      expect(res.json).toHaveBeenCalledWith(
        expect.arrayContaining([expect.objectContaining({ nome: 'Carlos' })])
      );
    });
  });

  // ── createStudent ─────────────────────────────────────────────────────────
  describe('createStudent', () => {
    it('returns 400 when required fields are missing', async () => {
      await executar(createStudent, professorReq({ body: { nome: 'Bob' } }), res);
      expect(res.status).toHaveBeenCalledWith(400);
    });

    it('returns 400 when turmaId is not a number', async () => {
      await executar(createStudent, professorReq({ body: { nome: 'Bob', email: 'b@t.com', senha: '12345678', turmaId: 'abc' } }), res);
      expect(res.status).toHaveBeenCalledWith(400);
    });

    it('returns 400 when turma does not belong to professor', async () => {
      prismaMock.turma.findFirst.mockResolvedValue(null);
      await executar(createStudent, professorReq({ body: { nome: 'Bob', email: 'b@t.com', senha: '12345678', turmaId: 5 } }), res);
      expect(res.status).toHaveBeenCalledWith(400);
    });

    it('creates student and returns 201', async () => {
      prismaMock.turma.findFirst.mockResolvedValue({ id: 1 });
      const aluno = { id: 3, nome: 'Bob', email: 'b@t.com' };
      prismaMock.$transaction.mockImplementation((cb: any) => cb(prismaMock));
      prismaMock.usuario.create.mockResolvedValue(aluno);
      prismaMock.matricula.create.mockResolvedValue({});

      await executar(createStudent, professorReq({ body: { nome: 'Bob', email: ' B@T.com ', senha: '12345678', turmaId: 1 } }), res);

      expect(prismaMock.usuario.create).toHaveBeenCalledWith(
        expect.objectContaining({ data: expect.objectContaining({ email: 'b@t.com' }) }),
      );
      expect(res.status).toHaveBeenCalledWith(201);
      expect(res.json).toHaveBeenCalledWith(expect.objectContaining({
        aluno: expect.objectContaining({ nome: 'Bob' }),
      }));
    });

    it('returns 400 for a minor without guardian consent', async () => {
      prismaMock.turma.findFirst.mockResolvedValue({ id: 1 });
      const nascimento = `${new Date().getFullYear() - 12}-01-01`;
      await executar(createStudent, 
        professorReq({ body: { nome: 'Bia', email: 'bia@t.com', senha: '12345678', turmaId: 1, dataNascimento: nascimento } }),
        res,
      );
      expect(res.status).toHaveBeenCalledWith(400);
      expect(prismaMock.usuario.create).not.toHaveBeenCalled();
    });

    it('stores guardian data and consent date for a minor', async () => {
      prismaMock.turma.findFirst.mockResolvedValue({ id: 1 });
      prismaMock.$transaction.mockImplementation((cb: any) => cb(prismaMock));
      prismaMock.usuario.create.mockResolvedValue({ id: 4, nome: 'Bia', email: 'bia@t.com' });
      prismaMock.matricula.create.mockResolvedValue({});
      const nascimento = `${new Date().getFullYear() - 12}-01-01`;

      await executar(createStudent, 
        professorReq({
          body: {
            nome: 'Bia', email: 'bia@t.com', senha: '12345678', turmaId: 1, dataNascimento: nascimento,
            responsavelNome: 'Rita', responsavelEmail: 'Rita@T.com', consentimentoResponsavel: true,
          },
        }),
        res,
      );

      expect(res.status).toHaveBeenCalledWith(201);
      const data = prismaMock.usuario.create.mock.calls[0][0].data;
      expect(data).toMatchObject({ responsavelNome: 'Rita', responsavelEmail: 'rita@t.com' });
      expect(data.dataNascimento).toBeInstanceOf(Date);
      expect(data.consentimentoResponsavelEm).toBeInstanceOf(Date);
    });

    it('does not store guardian data for an adult', async () => {
      prismaMock.turma.findFirst.mockResolvedValue({ id: 1 });
      prismaMock.$transaction.mockImplementation((cb: any) => cb(prismaMock));
      prismaMock.usuario.create.mockResolvedValue({ id: 5, nome: 'Rui', email: 'rui@t.com' });
      prismaMock.matricula.create.mockResolvedValue({});

      await executar(createStudent, 
        professorReq({ body: { nome: 'Rui', email: 'rui@t.com', senha: '12345678', turmaId: 1, dataNascimento: '1990-05-01', responsavelNome: '' } }),
        res,
      );

      expect(res.status).toHaveBeenCalledWith(201);
      const data = prismaMock.usuario.create.mock.calls[0][0].data;
      expect(data.consentimentoResponsavelEm).toBeUndefined();
      expect(data.responsavelNome).toBeUndefined();
    });

    it('returns 400 on duplicate email', async () => {
      prismaMock.turma.findFirst.mockResolvedValue({ id: 1 });
      prismaMock.$transaction.mockRejectedValue(Object.assign(new Error('unique'), { code: 'P2002' }));
      await executar(createStudent, professorReq({ body: { nome: 'Bob', email: 'dup@t.com', senha: '12345678', turmaId: 1 } }), res);
      expect(res.status).toHaveBeenCalledWith(400);
      expect(res.json).toHaveBeenCalledWith({ error: 'Email já cadastrado ou aluno já está nesta turma' });
    });

    it.each([
      [{ nome: 'Bob', email: 'b@t.com', senha: '123', turmaId: 1 }, 'A senha precisa ter pelo menos 8 caracteres'],
      [{ nome: 'Bob', email: 'not-an-email', senha: '12345678', turmaId: 1 }, 'Email inválido'],
      [{ nome: '  ', email: 'b@t.com', senha: '12345678', turmaId: 1 }, 'Nome, email e senha são obrigatórios'],
      [{ nome: 'Bob', email: 'b@t.com', senha: '12345678', turmaId: '1abc' }, 'Selecione uma turma para vincular o aluno'],
    ])('returns 400 for %o', async (body, erro) => {
      await executar(createStudent, professorReq({ body }), res);
      expect(res.status).toHaveBeenCalledWith(400);
      expect(res.json).toHaveBeenCalledWith({ error: erro });
      expect(prismaMock.turma.findFirst).not.toHaveBeenCalled();
    });
  });

  // ── updateStudent ─────────────────────────────────────────────────────────
  describe('updateStudent', () => {
    it('returns 400 for invalid id', async () => {
      await executar(updateStudent, professorReq({ params: { id: 'abc' } }), res);
      expect(res.status).toHaveBeenCalledWith(400);
    });

    it('returns 404 when student not linked to professor', async () => {
      prismaMock.matricula.findFirst.mockResolvedValue(null);
      await executar(updateStudent, professorReq({ params: { id: '99' } }), res);
      expect(res.status).toHaveBeenCalledWith(404);
    });

    it('returns 400 when no fields sent', async () => {
      prismaMock.matricula.findFirst.mockResolvedValue({ id: 1 });
      await executar(updateStudent, professorReq({ params: { id: '2' }, body: {} }), res);
      expect(res.status).toHaveBeenCalledWith(400);
    });

    it('updates student name and returns 200', async () => {
      prismaMock.matricula.findFirst.mockResolvedValue({ id: 1 });
      const updated = { id: 2, nome: 'New Name', email: 'b@t.com', criadoEm: new Date() };
      prismaMock.usuario.update.mockResolvedValue(updated);
      await executar(updateStudent, professorReq({ params: { id: '2' }, body: { nome: 'New Name' } }), res);
      expect(res.json).toHaveBeenCalledWith(updated);
    });

    it('hashes password when senha is provided', async () => {
      prismaMock.matricula.findFirst.mockResolvedValue({ id: 1 });
      prismaMock.usuario.update.mockResolvedValue({ id: 2, nome: 'Bob', email: 'b@t.com', criadoEm: new Date() });
      await executar(updateStudent, professorReq({ params: { id: '2' }, body: { senha: 'newpass1' } }), res);
      expect(bcrypt.hash).toHaveBeenCalledWith('newpass1', 10);
    });

    it('bumps versaoToken when the password changes (old sessions end)', async () => {
      prismaMock.matricula.findFirst.mockResolvedValue({ id: 1 });
      prismaMock.usuario.update.mockResolvedValue({ id: 2, nome: 'Bob', email: 'b@t.com', criadoEm: new Date() });
      await executar(updateStudent, professorReq({ params: { id: '2' }, body: { senha: 'newpass1' } }), res);
      expect(prismaMock.usuario.update.mock.calls[0][0].data.versaoToken).toEqual({ increment: 1 });
    });

    it('ignores an empty password (the edit form sends "" when it does not change)', async () => {
      prismaMock.matricula.findFirst.mockResolvedValue({ id: 1 });
      prismaMock.usuario.update.mockResolvedValue({ id: 2, nome: 'Bob', email: 'b@t.com', criadoEm: new Date() });
      await executar(updateStudent, professorReq({ params: { id: '2' }, body: { nome: 'Bob', email: 'b@t.com', senha: '' } }), res);
      expect(bcrypt.hash).not.toHaveBeenCalled();
      expect(prismaMock.usuario.update.mock.calls[0][0].data).toEqual({ nome: 'Bob', email: 'b@t.com' });
    });

    it.each([
      [{ email: '' }, 'Email não pode ser vazio'],
      [{ email: 'x' }, 'Email inválido'],
      [{ nome: '' }, 'Nome não pode ser vazio'],
      [{ senha: '123' }, 'A senha precisa ter pelo menos 8 caracteres'],
    ])('returns 400 for %o before touching the database', async (body, erro) => {
      await executar(updateStudent, professorReq({ params: { id: '2' }, body }), res);
      expect(res.status).toHaveBeenCalledWith(400);
      expect(res.json).toHaveBeenCalledWith({ error: erro });
      expect(prismaMock.usuario.update).not.toHaveBeenCalled();
    });
  });

  // ── deleteStudent ─────────────────────────────────────────────────────────
  describe('deleteStudent', () => {
    it('returns 400 for invalid id', async () => {
      await executar(deleteStudent, professorReq({ params: { id: 'xyz' } }), res);
      expect(res.status).toHaveBeenCalledWith(400);
    });

    it('returns 404 when student not linked to professor', async () => {
      prismaMock.matricula.findFirst.mockResolvedValue(null);
      await executar(deleteStudent, professorReq({ params: { id: '99' } }), res);
      expect(res.status).toHaveBeenCalledWith(404);
    });

    it('deletes student and returns 204', async () => {
      prismaMock.matricula.findFirst.mockResolvedValue({ id: 1 });
      prismaMock.arquivo.findMany.mockResolvedValue([]);
      prismaMock.$transaction.mockImplementation((cb: any) => cb(prismaMock));
      prismaMock.feedback.deleteMany.mockResolvedValue({});
      prismaMock.submissao.deleteMany.mockResolvedValue({});
      prismaMock.matricula.deleteMany.mockResolvedValue({});
      prismaMock.usuario.delete.mockResolvedValue({});

      await executar(deleteStudent, professorReq({ params: { id: '2' } }), res);

      expect(res.status).toHaveBeenCalledWith(204);
      expect(res.send).toHaveBeenCalled();
    });

    it('deletes the student files (Arquivo rows before the user, disk after commit)', async () => {
      prismaMock.matricula.findFirst.mockResolvedValue({ id: 1 });
      prismaMock.$transaction.mockImplementation((cb: any) => cb(prismaMock));
      const ordem: string[] = [];
      prismaMock.arquivo.findMany
        .mockResolvedValueOnce([{ id: 'a1' }, { id: 'a2' }]) // arquivos do aluno
        .mockResolvedValueOnce([{ caminho: 'x.pdf' }, { caminho: 'y.png' }]) // linhas apagadas
        .mockResolvedValueOnce([]); // caminhos ainda usados
      prismaMock.arquivo.deleteMany.mockImplementation(async () => { ordem.push('arquivo'); });
      prismaMock.usuario.delete.mockImplementation(async () => { ordem.push('usuario'); });

      await executar(deleteStudent, professorReq({ params: { id: '2' } }), res);

      expect(prismaMock.arquivo.findMany.mock.calls[0][0]).toMatchObject({ where: { donoId: 2 } });
      expect(ordem).toEqual(['arquivo', 'usuario']);
      expect(disco.removerDoDisco).toHaveBeenCalledWith(['x.pdf', 'y.png']);
      expect(res.status).toHaveBeenCalledWith(204);
    });
  });
});
