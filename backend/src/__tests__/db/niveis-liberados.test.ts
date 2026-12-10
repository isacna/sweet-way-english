// Níveis que o aluno vê, por turma e por aluno, contra o Postgres real (npm run test:db).
// Um nível escondido precisa ser bloqueado de verdade (lição, exercício, quiz e teste por id), não só sumir da tela.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import request from 'supertest';
import bcrypt from 'bcryptjs';

const temBanco = !!process.env.TEST_DATABASE_URL;

describe.skipIf(!temBanco)('Níveis liberados por turma e por aluno (Postgres real)', () => {
  let prisma: typeof import('../../database/client.js').prisma;
  let app: ReturnType<typeof import('../../app.js').createApp>;
  const tokens = { dona: '', outra: '', aluno: '', livre: '' };
  let turmaId = 0;
  let alunoId = 0;
  let licaoA2 = 0;
  let exercicioA2 = 0;
  let moduloA2 = 0;

  const como = (quem: keyof typeof tokens) => ({ Authorization: `Bearer ${tokens[quem]}` });
  const codigosDaTrilha = async (quem: keyof typeof tokens) => {
    const r = await request(app).get('/api/curso').set(como(quem));
    expect(r.status).toBe(200);
    return (r.body.niveis as { codigo: string }[]).map((n) => n.codigo);
  };

  beforeAll(async () => {
    ({ prisma } = await import('../../database/client.js'));
    const { createApp } = await import('../../app.js');
    app = createApp();
    // O banco de teste é compartilhado com os outros arquivos (que mexem no status do conteúdo): importa o que faltar
    // (idempotente) e garante A1 e A2 publicados
    const { importarConteudo } = await import('../../domain/conteudo/importar.js');
    await importarConteudo(prisma, { publicar: true });
    await prisma.modulo.updateMany({ where: { nivel: { codigo: { in: ['A1', 'A2'] } } }, data: { status: 'publicado' } });
    await prisma.licao.updateMany({
      where: { modulo: { nivel: { codigo: { in: ['A1', 'A2'] } } } },
      data: { status: 'publicado' },
    });

    const senha = await bcrypt.hash('senha1234', 4);
    const usuario = (nome: string, email: string, papel: 'aluno' | 'professor') =>
      prisma.usuario.create({ data: { nome, email, senha, papel } });
    const dona = await usuario('Dona Niveis', 'dona.niveis@teste.com', 'professor');
    await usuario('Outra Niveis', 'outra.niveis@teste.com', 'professor');
    alunoId = (await usuario('Aluno Niveis', 'aluno.niveis@teste.com', 'aluno')).id;
    await usuario('Aluno Livre', 'livre.niveis@teste.com', 'aluno');
    turmaId = (await prisma.turma.create({ data: { nome: 'Turma A1', codigoConvite: 'NIVTST01', professorId: dona.id } })).id;
    await prisma.matricula.create({ data: { alunoId, turmaId } });

    const modulo = await prisma.modulo.findFirstOrThrow({
      where: { status: 'publicado', nivel: { codigo: 'A2' } },
      orderBy: { ordem: 'asc' },
      include: {
        licoes: {
          where: { status: 'publicado' },
          orderBy: { ordem: 'asc' },
          take: 1,
          include: { exercicios: { where: { etapa: { not: 'quiz' } }, take: 1 } },
        },
      },
    });
    moduloA2 = modulo.id;
    licaoA2 = modulo.licoes[0].id;
    exercicioA2 = modulo.licoes[0].exercicios[0].id;

    for (const [quem, email] of [
      ['dona', 'dona.niveis@teste.com'],
      ['outra', 'outra.niveis@teste.com'],
      ['aluno', 'aluno.niveis@teste.com'],
      ['livre', 'livre.niveis@teste.com'],
    ] as const) {
      const r = await request(app).post('/api/auth/login').send({ email, senha: 'senha1234' });
      expect(r.status).toBe(200);
      tokens[quem] = r.body.token;
    }
  });

  afterAll(async () => {
    await prisma?.$disconnect();
  });

  it('a class limited to A1 shows only A1 to its student', async () => {
    const r = await request(app).put(`/api/turmas/${turmaId}/niveis`).set(como('dona')).send({ niveis: ['A1'] });
    expect(r.status).toBe(200);
    expect(await codigosDaTrilha('aluno')).toEqual(['A1']);
  });

  it('a hidden level is blocked by id too (lesson, exercise, quiz, module test)', async () => {
    expect((await request(app).get(`/api/curso/licoes/${licaoA2}`).set(como('aluno'))).status).toBe(404);
    const verificar = await request(app)
      .post(`/api/curso/exercicios/${exercicioA2}/verificar`)
      .set(como('aluno'))
      .send({ resposta: 'x' });
    expect(verificar.status).toBe(404);
    const quiz = await request(app).post(`/api/curso/licoes/${licaoA2}/quiz`).set(como('aluno')).send({ respostas: {} });
    expect(quiz.status).toBe(404);
    const teste = await request(app).post(`/api/curso/modulos/${moduloA2}/teste`).set(como('aluno'));
    expect(teste.status).toBeGreaterThanOrEqual(400);
  });

  it('certificates still list every level (hiding never erases what was earned)', async () => {
    const r = await request(app).get('/api/curso/certificados').set(como('aluno'));
    expect(r.status).toBe(200);
    expect(r.body.niveis.map((n: { nivel: { codigo: string } }) => n.nivel.codigo)).toEqual(['A1', 'A2']);
  });

  it("the student's own rule overrides the class, and an A2-only student starts at A2-M01", async () => {
    const definir = (niveis: unknown) =>
      request(app).put(`/api/professor/progresso/alunos/${alunoId}/niveis`).set(como('dona')).send({ niveis });
    const abrir = await definir(['A2', 'A1']);
    expect(abrir.status).toBe(200);
    expect(abrir.body.niveisLiberados).toEqual(['A1', 'A2']);
    expect(await codigosDaTrilha('aluno')).toEqual(['A1', 'A2']);

    await definir(['A2']);
    const r = await request(app).get('/api/curso').set(como('aluno'));
    expect(r.body.niveis.map((n: { codigo: string }) => n.codigo)).toEqual(['A2']);
    expect(r.body.niveis[0].modulos[0].desbloqueado).toBe(true);

    const progresso = await request(app).get('/api/professor/progresso').set(como('dona'));
    const linha = progresso.body.alunos.find((a: { id: number }) => a.id === alunoId);
    expect(linha).toMatchObject({ niveisLiberados: ['A2'], niveisVisiveis: ['A2'], origemNiveis: 'aluno' });

    // null volta a seguir a turma (A1)
    await definir(null);
    expect(await codigosDaTrilha('aluno')).toEqual(['A1']);
  });

  it('a student without a class and without a rule sees everything', async () => {
    expect(await codigosDaTrilha('livre')).toEqual(['A1', 'A2']);
  });

  it('validates the list and who may change it', async () => {
    const turma = (quem: keyof typeof tokens, niveis: unknown) =>
      request(app).put(`/api/turmas/${turmaId}/niveis`).set(como(quem)).send({ niveis });
    expect((await turma('dona', ['Z9'])).status).toBe(400);
    expect((await turma('dona', [])).status).toBe(400);
    expect((await turma('outra', ['A2'])).status).toBe(403);
    const aluno = await request(app)
      .put(`/api/professor/progresso/alunos/${alunoId}/niveis`)
      .set(como('outra'))
      .send({ niveis: ['A2'] });
    expect(aluno.status).toBe(404);
    expect(await codigosDaTrilha('aluno')).toEqual(['A1']);
  });

  it("the teacher opens the student's profile (ficha); another teacher gets 404", async () => {
    const r = await request(app).get(`/api/professor/progresso/alunos/${alunoId}/ficha`).set(como('dona'));
    expect(r.status).toBe(200);
    expect(r.body.aluno).toMatchObject({ id: alunoId, nome: 'Aluno Niveis', email: 'aluno.niveis@teste.com' });
    expect(r.body.turmas.map((t: { nome: string }) => t.nome)).toEqual(['Turma A1']);
    // A professora vê todos os níveis, marcando os que o aluno não vê
    expect(r.body.trilha.niveis.map((n: { codigo: string; visivel: boolean }) => [n.codigo, n.visivel])).toEqual([
      ['A1', true],
      ['A2', false],
    ]);
    expect(r.body.trilha).toMatchObject({ niveisVisiveis: ['A1'], origemNiveis: 'turma' });
    expect(r.body.resumo).toHaveProperty('xp');
    expect(Array.isArray(r.body.recentes)).toBe(true);
    const outra = await request(app).get(`/api/professor/progresso/alunos/${alunoId}/ficha`).set(como('outra'));
    expect(outra.status).toBe(404);
  });
});
