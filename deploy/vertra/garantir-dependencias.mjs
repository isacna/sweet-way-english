// Garante que backend/ e frontend/ têm as dependências do lockfile antes do build no Vertra Cloud.
// A plataforma guarda em cache a instalação conferindo só o package.json da raiz: quando só backend/ ou frontend/
// ganham uma dependência nova, o `postinstall` (npm ci) não roda de novo e o build quebra (aconteceu com o web-push).
// Aqui cada pasta guarda o hash do seu package-lock.json em node_modules/.sw-lock-hash; se mudou (ou falta), roda
// `npm ci` de novo. Sem mudança, não faz nada.
import { createHash } from 'node:crypto';
import { execSync } from 'node:child_process';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const raiz = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');

for (const pasta of ['backend', 'frontend']) {
  const dir = path.join(raiz, pasta);
  const hash = createHash('sha256').update(readFileSync(path.join(dir, 'package-lock.json'))).digest('hex');
  const marca = path.join(dir, 'node_modules', '.sw-lock-hash');
  const anterior = existsSync(marca) ? readFileSync(marca, 'utf8').trim() : '';
  if (anterior === hash) {
    console.log(`[vertra] ${pasta}: dependências em dia`);
    continue;
  }
  console.log(`[vertra] ${pasta}: package-lock.json mudou desde a última instalação; rodando npm ci...`);
  execSync('npm ci --include=dev --no-audit --no-fund', { cwd: dir, stdio: 'inherit' });
  writeFileSync(marca, hash);
}
