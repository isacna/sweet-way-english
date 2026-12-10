import { Router } from 'express';
import { authenticateToken, requireRole } from '../middlewares/auth.js';
import {
  listarConteudo,
  getLicaoConteudo,
  salvarLicao,
  alterarStatusLicao,
  alterarStatusModulo,
  getTesteModulo,
  salvarTesteModulo,
  verificarItem,
} from '../controllers/ConteudoController.js';
import {
  definirNiveisAluno,
  definirPontoPartida,
  fichaAluno,
  listarNiveisPublicados,
  progressoAlunos,
} from '../controllers/ProgressoController.js';
import { alterarStatusConjunto, getConjunto, listarConjuntos } from '../controllers/ConteudoModalidadesController.js';
import { alterarStatusProposta, listarPropostasConteudo } from '../controllers/RedacaoController.js';
import {
  criarLicao,
  criarModulo,
  editarModulo,
  excluirLicao,
  excluirModulo,
  getModuloConteudo,
  criarNivel,
  editarNivel,
  excluirNivel,
} from '../controllers/ConteudoEdicaoController.js';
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
conteudoRouter.put('/modulos/:id/teste', h(salvarTesteModulo));
// Criar, editar e excluir módulos e lições (ConteudoEdicaoController)
conteudoRouter.post('/niveis', h(criarNivel));
conteudoRouter.put('/niveis/:id', h(editarNivel));
conteudoRouter.delete('/niveis/:id', h(excluirNivel));
conteudoRouter.post('/modulos', h(criarModulo));
conteudoRouter.get('/modulos/:id', h(getModuloConteudo));
conteudoRouter.put('/modulos/:id', h(editarModulo));
conteudoRouter.delete('/modulos/:id', h(excluirModulo));
conteudoRouter.post('/modulos/:id/licoes', h(criarLicao));
conteudoRouter.delete('/licoes/:id', h(excluirLicao));
conteudoRouter.post('/exercicios/verificar', h(verificarItem));
// Modalidades (teste de nível, prática livre, simulados)
conteudoRouter.get('/conjuntos', h(listarConjuntos));
conteudoRouter.get('/conjuntos/:id', h(getConjunto));
conteudoRouter.patch('/conjuntos/:id/status', h(alterarStatusConjunto));
conteudoRouter.get('/redacoes', h(listarPropostasConteudo));
conteudoRouter.patch('/redacoes/:id/status', h(alterarStatusProposta));

const progressoRouter = Router();
progressoRouter.get('/', authenticateToken, requireRole('professor'), h(progressoAlunos));
progressoRouter.put('/alunos/:id/ponto-partida', authenticateToken, requireRole('professor'), h(definirPontoPartida));
progressoRouter.put('/alunos/:id/niveis', authenticateToken, requireRole('professor'), h(definirNiveisAluno));
progressoRouter.get('/niveis', authenticateToken, requireRole('professor'), h(listarNiveisPublicados));
progressoRouter.get('/alunos/:id/ficha', authenticateToken, requireRole('professor'), h(fichaAluno));

export { conteudoRouter, progressoRouter };
