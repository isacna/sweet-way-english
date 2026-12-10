import { Router } from 'express';
import { prisma } from '../../database/client.js';
import { logger } from '../../config/logger.js';
import { h } from '../asyncHandler.js';
import { authRouter } from './auth.routes.js';
import { classRouter } from './class.routes.js';
import { studentRouter } from './student.routes.js';
import { activityRouter, professorActivityRouter } from './activity.routes.js';
import { submissionRouter, professorSubmissionRouter } from './submission.routes.js';
import { feedbackRouter, studentFeedbackRouter } from './feedback.routes.js';
import { materialRouter } from './material.routes.js';
import { adminRouter } from './admin.routes.js';
import { avisoRouter } from './aviso.routes.js';
import { cursoRouter } from './curso.routes.js';
import { conteudoRouter, progressoRouter } from './conteudo.routes.js';
import { arquivoRouter } from './arquivo.routes.js';
import { lembreteRouter } from './lembrete.routes.js';
import { certificadoRouter } from './certificado.routes.js';
import { nivelamentoRouter } from './nivelamento.routes.js';
import { redacaoProfessoraRouter } from './redacao.routes.js';

const router = Router();

// Usado pelo healthcheck do Docker e pelo monitoramento: 503 se o banco não responde
router.get(
  '/health',
  h(async (req, res) => {
    try {
      await prisma.$queryRaw`SELECT 1`;
      res.json({ status: 'ok' });
    } catch (err) {
      (req.log ?? logger).error({ err }, 'Health check: banco indisponível');
      res.status(503).json({ status: 'erro', error: 'Banco de dados indisponível' });
    }
  })
);

router.use('/auth', authRouter);
router.use('/turmas', classRouter);
router.use('/turmas/:turmaId/atividades', activityRouter);
router.use('/turmas/:turmaId/avisos', avisoRouter);
router.use('/turmas/:id/materiais', materialRouter);
router.use('/professor/alunos', studentRouter);
router.use('/professor/atividades', professorActivityRouter);
router.use('/professor/submissoes', professorSubmissionRouter);
router.use('/atividades/:id/submissoes', submissionRouter);
router.use('/submissoes/:id/feedback', feedbackRouter);
router.use('/alunos', studentFeedbackRouter);
router.use('/curso', cursoRouter);
router.use('/conteudo', conteudoRouter);
router.use('/professor/progresso', progressoRouter);
router.use('/professor/redacoes', redacaoProfessoraRouter);
router.use('/arquivos', arquivoRouter);
router.use('/lembretes', lembreteRouter);
router.use('/certificados', certificadoRouter); // público: conferência de certificado pelo código
router.use('/nivelamento', nivelamentoRouter); // público: teste de nível para visitantes
router.use('/', adminRouter);

export { router };
