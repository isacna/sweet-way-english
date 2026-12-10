import { Router } from 'express';
import rateLimit from 'express-rate-limit';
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
import { concluirPratica, getPratica, listarPraticas, verificarItemPratica } from '../controllers/PraticaController.js';
import {
  finalizarSimulado,
  getTentativaSimulado,
  iniciarSimulado,
  listarSimulados,
} from '../controllers/SimuladoController.js';
import { enviarRedacao, getProposta, listarPropostas, salvarRascunho } from '../controllers/RedacaoController.js';
import {
  definirHoraLembrete,
  getNotificacoes,
  removerInscricaoPush,
  salvarInscricaoPush,
  testarNotificacao,
} from '../controllers/NotificacoesController.js';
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
router.get('/pratica', h(listarPraticas));
router.get('/pratica/:id', h(getPratica));
router.post('/pratica/itens/:id/verificar', h(verificarItemPratica));
router.post('/pratica/:id/concluir', h(concluirPratica));
router.get('/simulados', h(listarSimulados));
router.post('/simulados/:id/iniciar', h(iniciarSimulado));
router.post('/simulados/tentativas/:id', h(finalizarSimulado));
router.get('/simulados/tentativas/:id', h(getTentativaSimulado));
router.get('/redacoes', h(listarPropostas));
router.get('/redacoes/:id', h(getProposta));
router.put('/redacoes/:id/rascunho', h(salvarRascunho));
router.post('/redacoes/:id/enviar', h(enviarRedacao));

// Lembrete diário por notificação (Web Push)
const testeLimiter = rateLimit({
  windowMs: 10 * 60 * 1000,
  limit: 5,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  message: { error: 'Muitos testes seguidos. Tente de novo em alguns minutos.' },
  skip: () => process.env.NODE_ENV === 'test',
});
router.get('/notificacoes', h(getNotificacoes));
router.patch('/notificacoes', h(definirHoraLembrete));
router.put('/notificacoes/inscricao', h(salvarInscricaoPush));
router.delete('/notificacoes/inscricao', h(removerInscricaoPush));
router.post('/notificacoes/teste', testeLimiter, h(testarNotificacao));

export { router as cursoRouter };
