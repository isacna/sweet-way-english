import 'dotenv/config';
import { z } from 'zod';

const envSchema = z.object({
  JWT_SECRET: z
    .string({ error: 'JWT_SECRET é obrigatório (defina no .env)' })
    .min(16, 'JWT_SECRET precisa ter pelo menos 16 caracteres'),
  // Também é o maxAge do cookie de sessão: use um número seguido de s, m, h, d ou w (ex.: 7d, 12h)
  JWT_EXPIRES_IN: z
    .string()
    .default('7d')
    .refine((v) => duracaoEmMs(v) !== null, 'JWT_EXPIRES_IN deve ser como 7d, 12h, 30m ou 3600 (segundos)'),
  PORT: z.coerce.number().int().positive().default(3333),
  APP_URL: z.string().default('http://localhost:3333'),
  // Origens permitidas no CORS, separadas por vírgula
  CORS_ORIGIN: z.string().default('http://localhost:3000'),
  UPLOAD_MAX_MB: z.coerce.number().positive().default(10),
  // Pasta dos uploads (relativa ao diretório de trabalho). Nada nela é servido direto: ver src/storage/arquivos.ts
  UPLOAD_DIR: z.string().min(1).default('uploads'),
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  // Atrás de proxy reverso (Caddy/Nginx): número de proxies confiáveis, para req.ip e o rate limit verem o IP real.
  // 0 = sem proxy (padrão em dev).
  TRUST_PROXY: z.coerce.number().int().min(0).default(0),
  // Cookie de sessão com a flag Secure (só HTTPS). Ligado sempre em produção; COOKIE_SECURE=1 liga fora dela.
  COOKIE_SECURE: z.enum(['0', '1', '']).optional(),
  // E-mail transacional (recuperar senha). Sem RESEND_API_KEY, as mensagens só aparecem no log (dev).
  RESEND_API_KEY: z.string().optional(),
  EMAIL_FROM: z.string().min(1).default('Sweet Way English <onboarding@resend.dev>'),
  // Endereço público do frontend, usado nos links enviados por e-mail
  FRONTEND_URL: z.url('FRONTEND_URL precisa ser uma URL (ex.: https://app.exemplo.com)').default('http://localhost:3000'),
  // Postgres. O client do Prisma (database/client.ts) lê direto do process.env, porque os scripts também o usam;
  // aqui só para o servidor avisar na subida se faltar.
  DATABASE_URL: z.string().optional(),
  // Captcha Cloudflare Turnstile no login, cadastro e "esqueci a senha" (contra robôs). Sem a chave secreta, desligado.
  // As duas vêm do painel da Cloudflare (Turnstile → Add site). A do site é pública (vai para o navegador).
  TURNSTILE_SITE_KEY: z.string().optional(),
  TURNSTILE_SECRET_KEY: z.string().optional(),
  // Notificações (Web Push) do lembrete diário. Sem as duas chaves, a função fica desligada (o painel nem oferece).
  // Gere o par uma vez com `npx web-push generate-vapid-keys`; trocar as chaves derruba todas as inscrições.
  VAPID_PUBLIC_KEY: z.string().optional(),
  VAPID_PRIVATE_KEY: z.string().optional(),
  // Contato do remetente exigido pelos serviços de push (mailto: ou https:). Padrão: FRONTEND_URL se for https.
  VAPID_SUBJECT: z.string().optional(),
  // 0 = não roda o agendador do lembrete diário dentro do servidor (outro processo ou cron chama `lembretes:push`)
  LEMBRETES_PUSH_AGENDADOR: z.enum(['0', '1']).default('1'),
  // Nível dos logs (pino). Nos testes (NODE_ENV=test) os logs ficam desligados.
  LOG_LEVEL: z.enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent']).default('info'),
});

/** Converte JWT_EXPIRES_IN (`7d`, `12h`, `30m`, `3600`) em milissegundos, para o maxAge do cookie. */
export function duracaoEmMs(valor: string): number | null {
  const m = /^(\d+)\s*(s|m|h|d|w)?$/.exec(valor.trim());
  if (!m) return null;
  const unidade = { s: 1, m: 60, h: 3600, d: 86400, w: 604800 }[(m[2] ?? 's') as 's'];
  return Number(m[1]) * unidade * 1000;
}

const parsed = envSchema.safeParse(process.env);
if (!parsed.success) {
  const problemas = parsed.error.issues.map((i) => `  - ${i.path.join('.')}: ${i.message}`).join('\n');
  throw new Error(`Variáveis de ambiente inválidas:\n${problemas}`);
}

export const env = {
  ...parsed.data,
  corsOrigins: parsed.data.CORS_ORIGIN.split(',').map((o) => o.trim()).filter(Boolean),
  sessaoMaxAgeMs: duracaoEmMs(parsed.data.JWT_EXPIRES_IN)!,
  cookieSecure: parsed.data.NODE_ENV === 'production' || parsed.data.COOKIE_SECURE === '1',
  frontendUrl: parsed.data.FRONTEND_URL.replace(/\/+$/, ''),
};
