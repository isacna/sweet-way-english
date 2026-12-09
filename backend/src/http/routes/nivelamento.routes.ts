import { Router } from 'express';
import rateLimit from 'express-rate-limit';
import { corrigirTesteNivelPublico, getTesteNivel } from '../controllers/NivelamentoController.js';
import { h } from '../asyncHandler.js';

// Teste de nível público (sem login), para visitantes. Corrigir roda a correção de 30 itens: o limite por IP
// evita abuso. Desligado nos testes, como os limites de /auth.
const router = Router();

const corrigirLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 20,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  message: { error: 'Muitas tentativas. Tente novamente em alguns minutos.' },
  skip: () => process.env.NODE_ENV === 'test',
});

router.get('/', h(getTesteNivel));
router.post('/corrigir', corrigirLimiter, h(corrigirTesteNivelPublico));

export { router as nivelamentoRouter };
