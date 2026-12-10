import { Router } from 'express';
import rateLimit from 'express-rate-limit';
import {
  registerStudent,
  login,
  logout,
  me,
  esqueciSenha,
  redefinirSenha,
} from '../controllers/AuthController.js';
import { authenticateToken } from '../middlewares/auth.js';
import { h } from '../asyncHandler.js';
import { exigirCaptcha } from '../middlewares/captcha.js';
import { normalizarEmail } from '../../domain/email.js';

const router = Router();
const MSG_LIMITE = { error: 'Muitas tentativas. Tente novamente em alguns minutos.' };

const comum = {
  windowMs: 15 * 60 * 1000,
  standardHeaders: 'draft-8' as const,
  legacyHeaders: false,
  message: MSG_LIMITE,
  // Desligado nos testes
  skip: () => process.env.NODE_ENV === 'test',
};

// Login por IP: conta só as tentativas erradas (status >= 400). Uma turma inteira entrando junta na mesma rede da
// escola não esbarra no limite; quem tenta adivinhar senhas, sim.
const loginIpLimiter = rateLimit({ ...comum, limit: 30, skipSuccessfulRequests: true });

// Login por conta: 10 erros no mesmo e-mail em 15 min bloqueiam aquele e-mail, venha de onde vier (botnet com vários
// IPs atacando uma conta). Acertar a senha não conta.
const loginContaLimiter = rateLimit({
  ...comum,
  limit: 10,
  skipSuccessfulRequests: true,
  keyGenerator: (req) => {
    const email = typeof req.body?.email === 'string' ? normalizarEmail(req.body.email) : '';
    return `conta:${email || 'vazio'}`;
  },
});

// Cadastro e redefinição de senha: limite próprio por IP
const cadastroLimiter = rateLimit({ ...comum, limit: 20 });

// Pedir link de nova senha dispara e-mail: limite bem mais baixo por IP
const esqueciLimiter = rateLimit({ ...comum, limit: 5 });

// Professores não se cadastram sozinhos: são criados pelo admin em /admin/professores.
// exigirCaptcha: Cloudflare Turnstile contra robôs (desligado sem TURNSTILE_SECRET_KEY).
router.post('/register/aluno', cadastroLimiter, exigirCaptcha, h(registerStudent));
router.post('/login', loginIpLimiter, loginContaLimiter, exigirCaptcha, h(login));
router.post('/logout', h(logout));
router.get('/me', authenticateToken, h(me));
router.post('/esqueci-senha', esqueciLimiter, exigirCaptcha, h(esqueciSenha));
router.post('/redefinir-senha', cadastroLimiter, h(redefinirSenha));

export { router as authRouter };
