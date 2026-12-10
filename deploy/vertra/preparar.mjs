// Build do frontend para o Vertra Cloud: `next build` com o rewrite /api apontando para o backend no mesmo container,
// e cópia de .next/static e public/ para dentro do pacote standalone (o que o frontend/Dockerfile faz com COPY).
import { execSync } from 'node:child_process';
import { cpSync, existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { acharServidor } from './preparar-util.mjs';

const raiz = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const frontend = path.join(raiz, 'frontend');
const portaBackend = process.env.BACKEND_PORT || '3333';

execSync('npm run build', {
  cwd: frontend,
  stdio: 'inherit',
  env: {
    ...process.env,
    // Fixado no build (rewrites vão para o routes-manifest). 127.0.0.1 e não localhost: o backend escuta em IPv4.
    BACKEND_URL: `http://127.0.0.1:${portaBackend}`,
    NEXT_TELEMETRY_DISABLED: '1',
    // A checagem de tipos do next build estoura 1 GB; o CI já roda `tsc --noEmit` em todo PR (next.config.ts).
    NEXT_SEM_CHECAGEM_TIPOS: '1',
  },
});

const standalone = path.join(frontend, '.next', 'standalone');
const dirServidor = acharServidor(standalone);
if (!dirServidor) throw new Error(`server.js não encontrado em ${standalone}`);
cpSync(path.join(frontend, '.next', 'static'), path.join(dirServidor, '.next', 'static'), { recursive: true });
if (existsSync(path.join(frontend, 'public'))) {
  cpSync(path.join(frontend, 'public'), path.join(dirServidor, 'public'), { recursive: true });
}
console.log(`[vertra] frontend standalone pronto em ${path.relative(raiz, dirServidor)}`);
