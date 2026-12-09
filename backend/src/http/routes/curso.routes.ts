import { Router } from 'express';
import { authenticateToken, requireRole } from '../middlewares/auth.js';
import {
  getTrilha,
  getLicao,
  salvarNota,
  verificarExercicio,
  enviarQuiz,
  listarRevisao,
  responderRevisao,
  pularRevisao,
  iniciarTeste,
  finalizarTentativa,
  atualizarPerfil,
} from '../controllers/CursoController.js';
import { getConquistas, getCertificados } from '../controllers/ConquistasController.js';
import { aplicarTesteNivel, enviarTesteNivel, getMeuTesteNivel } from '../controllers/NivelamentoController.js';
import { h } from '../asyncHandler.js';

// Curso autoguiado — aluno. Contrato em docs/api-curso.md.
const router = Router();
router.use(authenticateToken, requireRole('aluno'));

router.get('/', h(getTrilha));
router.get('/licoes/:id', h(getLicao));
router.put('/licoes/:id/nota', h(salvarNota));
router.post('/exercicios/:id/verificar', h(verificarExercicio));
router.post('/licoes/:id/quiz', h(enviarQuiz));
router.get('/revisao', h(listarRevisao));
router.post('/revisao/:exercicioId', h(responderRevisao));
router.post('/revisao/:exercicioId/pular', h(pularRevisao));
router.post('/modulos/:id/teste', h(iniciarTeste));
router.post('/tentativas/:id', h(finalizarTentativa));
router.patch('/perfil', h(atualizarPerfil));
router.get('/conquistas', h(getConquistas));
router.get('/certificados', h(getCertificados));
// Modalidades além da trilha (docs/plano-modalidades.md)
router.get('/nivelamento', h(getMeuTesteNivel));
router.post('/nivelamento', h(enviarTesteNivel));
router.post('/nivelamento/aplicar', h(aplicarTesteNivel));

export { router as cursoRouter };
