import { Router } from 'express';
import { authenticateToken, requireRole } from '../middlewares/auth.js';
import {
  listarConteudo,
  getLicaoConteudo,
  salvarLicao,
  alterarStatusLicao,
  alterarStatusModulo,
  getTesteModulo,
  verificarItem,
} from '../controllers/ConteudoController.js';
import { progressoAlunos } from '../controllers/ProgressoController.js';
import { alterarStatusConjunto, getConjunto, listarConjuntos } from '../controllers/ConteudoModalidadesController.js';
import { alterarStatusProposta, listarPropostasConteudo } from '../controllers/RedacaoController.js';
import { h } from '../asyncHandler.js';

// Curso autoguiado — professora (revisão/publicação do conteúdo e progresso dos alunos).
const conteudoRouter = Router();
conteudoRouter.use(authenticateToken, requireRole('professor'));
conteudoRouter.get('/', h(listarConteudo));
conteudoRouter.get('/licoes/:id', h(getLicaoConteudo));
conteudoRouter.put('/licoes/:id', h(salvarLicao));
conteudoRouter.patch('/licoes/:id/status', h(alterarStatusLicao));
conteudoRouter.patch('/modulos/:id/status', h(alterarStatusModulo));
conteudoRouter.get('/modulos/:id/teste', h(getTesteModulo));
conteudoRouter.post('/exercicios/verificar', h(verificarItem));
// Modalidades (teste de nível, prática livre, simulados)
conteudoRouter.get('/conjuntos', h(listarConjuntos));
conteudoRouter.get('/conjuntos/:id', h(getConjunto));
conteudoRouter.patch('/conjuntos/:id/status', h(alterarStatusConjunto));
conteudoRouter.get('/redacoes', h(listarPropostasConteudo));
conteudoRouter.patch('/redacoes/:id/status', h(alterarStatusProposta));

const progressoRouter = Router();
progressoRouter.get('/', authenticateToken, requireRole('professor'), h(progressoAlunos));

export { conteudoRouter, progressoRouter };
