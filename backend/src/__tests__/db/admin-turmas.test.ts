// Admin vê e gerencia as turmas de todos os professores; professor comum só as suas (npm run test:db).
// Contra o Postgres real: as consultas de verdade (filtros de turma) rodam, não mocks.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import request from 'supertest';
import bcrypt from 'bcryptjs';

const temBanco = !!process.env.TEST_DATABASE_URL;

describe.skipIf(!temBanco)('Admin vê as turmas de todos (Postgres real)', () => {
  let prisma: typeof import('../../database/client.js').prisma;
  let app: ReturnType<typeof import('../../app.js').createApp>;
  const tokens: Record<'dona' | 'admin' | 'outra', string> = { dona: '', admin: '', outra: '' };
  let adminId = 0;
  let turmaId = 0;
  let atividadeId = 0;
  let submissaoId = 0;
  let alunoId = 0;

  const como = (quem: keyof typeof tokens) => ({ Authorization: `Bearer ${tokens[quem]}` });

  beforeAll(async () => {
    ({ prisma } = await import('../../database/client.js'));
    const { createApp } = await import('../../app.js');
    app = createApp();

    const senha = await bcrypt.hash('senha1234', 4);
    const criar = (nome: string, email: string, admin: boolean) =>
      prisma.usuario.create({ data: { nome, email, senha, papel: 'professor', admin } });
    const dona = await criar('Dona da Turma', 'dona.turma@teste.com', false);
    adminId = (await criar('Admin da Escola', 'admin.escola@teste.com', true)).id;
    await criar('Outra Professora', 'outra.prof@teste.com', false);

    const turma = await prisma.turma.create({
      data: { nome: 'Turma da Dona', codigoConvite: 'ADMTST01', professorId: dona.id },
    });
    turmaId = turma.id;
    const aluno = await prisma.usuario.create({
      data: { nome: 'Aluno da Dona', email: 'aluno.dona@teste.com', senha, papel: 'aluno' },
    });
    alunoId = aluno.id;
    await prisma.matricula.create({ data: { alunoId, turmaId } });
    const atividade = await prisma.atividade.create({
      data: { titulo: 'Redação', descricao: 'Escreva', dataEntrega: new Date(Date.now() + 864e5), turmaId },
    });
    atividadeId = atividade.id;
    submissaoId = (await prisma.submissao.create({ data: { atividadeId, alunoId, conteudo: 'My text' } })).id;

    for (const [quem, email] of [
      ['dona', 'dona.turma@teste.com'],
      ['admin', 'admin.escola@teste.com'],
      ['outra', 'outra.prof@teste.com'],
    ] as const) {
      const r = await request(app).post('/api/auth/login').send({ email, senha: 'senha1234' });
      expect(r.status).toBe(200);
      tokens[quem] = r.body.token;
    }
  });

  afterAll(async () => {
    await prisma?.$disconnect();
  });

  it('admin lists the class of another professor, with the owner name', async () => {
    const r = await request(app).get('/api/turmas').set(como('admin'));
    expect(r.status).toBe(200);
    const turma = r.body.find((t: { id: number }) => t.id === turmaId);
    expect(turma?.professor?.nome).toBe('Dona da Turma');
  });

  it('a regular professor does not see it', async () => {
    const r = await request(app).get('/api/turmas').set(como('outra'));
    expect(r.body.some((t: { id: number }) => t.id === turmaId)).toBe(false);
    expect((await request(app).get(`/api/turmas/${turmaId}`).set(como('outra'))).status).toBe(403);
    expect((await request(app).get(`/api/atividades/${atividadeId}/submissoes`).set(como('outra'))).status).toBe(403);
  });

  it('admin opens the class, its submissions and its students', async () => {
    expect((await request(app).get(`/api/turmas/${turmaId}`).set(como('admin'))).status).toBe(200);
    const entregas = await request(app).get(`/api/atividades/${atividadeId}/submissoes`).set(como('admin'));
    expect(entregas.status).toBe(200);
    expect(entregas.body).toHaveLength(1);
    const alunos = await request(app).get('/api/professor/alunos').set(como('admin'));
    expect(alunos.body.some((a: { id: number }) => a.id === alunoId)).toBe(true);
    const progresso = await request(app).get('/api/professor/progresso').set(como('admin'));
    expect(progresso.body.alunos.some((a: { id: number }) => a.id === alunoId)).toBe(true);
  });

  it('admin creates an activity and grades a submission in that class (the grade is signed by the admin)', async () => {
    const nova = await request(app)
      .post(`/api/turmas/${turmaId}/atividades`)
      .set(como('admin'))
      .field('titulo', 'Lista 2')
      .field('descricao', 'Exercícios')
      .field('dataEntrega', new Date(Date.now() + 2 * 864e5).toISOString());
    expect(nova.status).toBe(201);
    const nota = await request(app)
      .post(`/api/submissoes/${submissaoId}/feedback`)
      .set(como('admin'))
      .send({ comentario: 'Muito bem', nota: 9 });
    expect(nota.status).toBe(201);
    const fb = await prisma.feedback.findUniqueOrThrow({ where: { submissaoId } });
    expect(fb.professorId).toBe(adminId);
  });

  it('losing admin takes effect on the next request (admin is read from the database)', async () => {
    await prisma.usuario.update({ where: { id: adminId }, data: { admin: false } });
    expect((await request(app).get(`/api/turmas/${turmaId}`).set(como('admin'))).status).toBe(403);
    await prisma.usuario.update({ where: { id: adminId }, data: { admin: true } });
  });

  it('the owner keeps full access', async () => {
    expect((await request(app).get(`/api/turmas/${turmaId}`).set(como('dona'))).status).toBe(200);
  });

  describe('ponto de partida definido pela professora', () => {
    let moduloId = 0;
    let semTurmaId = 0;

    beforeAll(async () => {
      // Um módulo publicado (o conteúdo do curso, importado já publicado, se este arquivo rodar sozinho)
      let modulo = await prisma.modulo.findFirst({ where: { status: 'publicado' }, orderBy: { id: 'asc' } });
      if (!modulo) {
        const { importarConteudo } = await import('../../domain/conteudo/importar.js');
        await importarConteudo(prisma, { publicar: true });
        modulo = await prisma.modulo.findFirstOrThrow({ where: { status: 'publicado' }, orderBy: { id: 'asc' } });
      }
      moduloId = modulo.id;
      const senha = await bcrypt.hash('senha1234', 4);
      semTurmaId = (
        await prisma.usuario.create({
          data: { nome: 'Aluno Sem Turma', email: 'sem.turma.partida@teste.com', senha, papel: 'aluno' },
        })
      ).id;
    });

    const definir = (quem: keyof typeof tokens, aluno: number, modulo: number | null) =>
      request(app).put(`/api/professor/progresso/alunos/${aluno}/ponto-partida`).set(como(quem)).send({ moduloId: modulo });

    it("admin sets the starting point of another professor's student", async () => {
      expect((await definir('admin', alunoId, moduloId)).status).toBe(200);
      const perfil = await prisma.perfilAprendiz.findUniqueOrThrow({ where: { usuarioId: alunoId } });
      expect(perfil.pontoPartidaModuloId).toBe(moduloId);
    });

    it('a regular professor can set it for a student without a class', async () => {
      expect((await definir('outra', semTurmaId, moduloId)).status).toBe(200);
      expect((await definir('outra', semTurmaId, null)).status).toBe(200);
      const perfil = await prisma.perfilAprendiz.findUniqueOrThrow({ where: { usuarioId: semTurmaId } });
      expect(perfil.pontoPartidaModuloId).toBeNull();
    });

    it("a regular professor cannot touch another professor's student (404)", async () => {
      expect((await definir('outra', alunoId, null)).status).toBe(404);
      const perfil = await prisma.perfilAprendiz.findUniqueOrThrow({ where: { usuarioId: alunoId } });
      expect(perfil.pontoPartidaModuloId).toBe(moduloId);
    });
  });
});
