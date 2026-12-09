import { existsSync, readdirSync, statSync } from 'node:fs';
import path from 'node:path';

/** O Next põe server.js na raiz do standalone ou em <subpasta>/ quando acha um workspace acima do projeto. */
export function acharServidor(dir) {
  if (!existsSync(dir)) return null;
  if (existsSync(path.join(dir, 'server.js'))) return dir;
  for (const nome of readdirSync(dir)) {
    const sub = path.join(dir, nome);
    if (nome !== 'node_modules' && statSync(sub).isDirectory() && existsSync(path.join(sub, 'server.js'))) return sub;
  }
  return null;
}
