import { Router } from 'express';
import { authenticateToken, requireRole } from '../middlewares/auth.js';
import { corrigirRedacao, getRedacaoProfessora, listarRedacoesProfessora } from '../controllers/RedacaoController.js';
import { h } from '../asyncHandler.js';

// Professora: fila de correção das redações (docs/plano-modalidades.md §3.4). Qualquer professora corrige,
// como os "alunos sem turma" do piloto.
const router = Router();
router.use(authenticateToken, requireRole('professor'));

router.get('/', h(listarRedacoesProfessora));
router.get('/:id', h(getRedacaoProfessora));
router.post('/:id/correcao', h(corrigirRedacao));

export { router as redacaoProfessoraRouter };
