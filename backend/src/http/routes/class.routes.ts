import { Router } from 'express';
import { authenticateToken, requireRole } from '../middlewares/auth.js';
import { createClass, listClasses, getClassById, joinClass, definirNiveisDaTurma } from '../controllers/ClassController.js';
import { h } from '../asyncHandler.js';

const router = Router();

router.post('/', authenticateToken, requireRole('professor'), h(createClass));
router.get('/', authenticateToken, requireRole('professor', 'aluno'), h(listClasses));
router.get('/:id', authenticateToken, requireRole('professor', 'aluno'), h(getClassById));
router.post('/entrar', authenticateToken, requireRole('aluno'), h(joinClass));
// Níveis do curso que os alunos da turma veem (dona da turma ou admin)
router.put('/:id/niveis', authenticateToken, requireRole('professor'), h(definirNiveisDaTurma));

export { router as classRouter };
