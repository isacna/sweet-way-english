// Sobe o app inteiro num container do Vertra Cloud (deploy/vertra/LEIA-ME.md):
//   1. grava os certificados TLS do banco (variáveis DB_SSL_*) em arquivos, para o `prisma migrate deploy`;
//   2. aplica as migrações e, com SEED_ON_START=1, roda o seed (o que o backend/entrypoint.sh faz no Docker);
//   3. inicia o backend em 127.0.0.1:BACKEND_PORT (3333) e o Next em 0.0.0.0:PORT (80, definido pela plataforma).
// Se um dos dois processos morrer, derruba o outro e sai com erro, para o auto-restart da plataforma agir.
import { execFileSync, spawn } from 'node:child_process';
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { acharServidor } from './preparar-util.mjs';

const raiz = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const backend = path.join(raiz, 'backend');
const bin = (nome) => path.join(backend, 'node_modules', '.bin', nome);
const log = (msg) => console.log(`[vertra] ${msg}`);

// A plataforma reserva NODE_ENV (não dá para definir no painel); o app sempre roda como produção aqui
// (cookie Secure, sem contas de demonstração no seed, logs em JSON).
process.env.NODE_ENV = 'production';

const portaWeb = process.env.PORT || '80';
const portaBackend = process.env.BACKEND_PORT || '3333';

if (!process.env.DATABASE_URL) {
  console.error('[vertra] DATABASE_URL não definida.');
  process.exit(1);
}

// Uploads: caminho absoluto fora das pastas de código, para sobreviver a um novo deploy.
const pastaUploads = path.resolve(backend, process.env.UPLOAD_DIR || 'uploads');
mkdirSync(pastaUploads, { recursive: true });

// ---- 1. Certificados do banco para o motor de migração do Prisma (URL com sslcert = CA e sslidentity = PKCS#12)
const lerPem = (v) => {
  const t = v?.trim();
  if (!t) return undefined;
  return t.startsWith('-----BEGIN') ? t.replace(/\\n/g, '\n') : readFileSync(t, 'utf8');
};

function urlDeMigracao() {
  const url = process.env.DATABASE_URL;
  const cert = lerPem(process.env.DB_SSL_CERT);
  if (!cert) return url;
  const dir = mkdtempSync(path.join(os.tmpdir(), 'sw-db-'));
  chmodSync(dir, 0o700);
  const gravar = (nome, conteudo) => {
    const arq = path.join(dir, nome);
    writeFileSync(arq, conteudo, { mode: 0o600 });
    return arq;
  };
  const ca = lerPem(process.env.DB_SSL_CA);
  const arqCert = gravar('client.crt', cert);
  const arqKey = gravar('client.key', lerPem(process.env.DB_SSL_KEY) ?? '');
  let arqP12;
  if (process.env.DB_SSL_P12?.trim()) {
    const v = process.env.DB_SSL_P12.trim();
    arqP12 = existsSync(v) ? v : gravar('client.p12', Buffer.from(v, 'base64'));
  } else {
    arqP12 = path.join(dir, 'client.p12');
    execFileSync('openssl', ['pkcs12', '-export', '-in', arqCert, '-inkey', arqKey, '-out', arqP12, '-passout', 'pass:']);
  }
  const u = new URL(url);
  for (const chave of [...u.searchParams.keys()]) if (chave.toLowerCase().startsWith('ssl')) u.searchParams.delete(chave);
  u.searchParams.set('sslmode', 'require');
  if (ca) u.searchParams.set('sslcert', gravar('ca.pem', ca));
  u.searchParams.set('sslidentity', arqP12);
  u.searchParams.set('sslpassword', '');
  return u.toString();
}

// ---- 2. Migrações e seed
const envMigracao = { ...process.env, DATABASE_URL: urlDeMigracao() };
log('aplicando migrações (prisma migrate deploy)...');
execFileSync(bin('prisma'), ['migrate', 'deploy'], { cwd: backend, stdio: 'inherit', env: envMigracao });

if (process.env.SEED_ON_START === '1') {
  log('rodando o seed (SEED_ON_START=1)...');
  execFileSync(bin('tsx'), ['prisma/seed.ts'], { cwd: backend, stdio: 'inherit', env: process.env });
} else {
  log('seed ignorado (SEED_ON_START=1 para rodar).');
}

// ---- 3. Processos
const dirNext = acharServidor(path.join(raiz, 'frontend', '.next', 'standalone'));
if (!dirNext) {
  console.error('[vertra] build do frontend não encontrado (rode npm run build na raiz).');
  process.exit(1);
}

const filhos = [];
let encerrando = false;
function iniciar(nome, args, cwd, env) {
  const p = spawn(process.execPath, args, { cwd, env, stdio: 'inherit' });
  p.on('exit', (codigo, sinal) => {
    if (encerrando) return;
    console.error(`[vertra] ${nome} saiu (código ${codigo}, sinal ${sinal}); encerrando o container.`);
    encerrar(1);
  });
  filhos.push(p);
}
function encerrar(codigo) {
  encerrando = true;
  for (const p of filhos) if (p.exitCode === null) p.kill('SIGTERM');
  setTimeout(() => process.exit(codigo), 5000).unref();
  Promise.all(filhos.map((p) => (p.exitCode !== null ? null : new Promise((r) => p.once('exit', r))))).then(() =>
    process.exit(codigo),
  );
}
process.on('SIGTERM', () => encerrar(0));
process.on('SIGINT', () => encerrar(0));

iniciar('backend', ['dist/server.js'], backend, {
  ...process.env,
  PORT: portaBackend,
  UPLOAD_DIR: pastaUploads,
});
iniciar('frontend', ['server.js'], dirNext, {
  ...process.env,
  PORT: portaWeb,
  HOSTNAME: '0.0.0.0',
  BACKEND_URL: `http://127.0.0.1:${portaBackend}`,
  NEXT_TELEMETRY_DISABLED: '1',
});
log(`backend em 127.0.0.1:${portaBackend}, frontend em 0.0.0.0:${portaWeb}`);
