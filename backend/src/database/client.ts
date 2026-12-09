import 'dotenv/config';
import { readFileSync } from 'node:fs';
import type { ConnectionOptions } from 'node:tls';
import { PrismaClient } from './generated/prisma/client.js';
import { PrismaPg } from '@prisma/adapter-pg';

/** Valor PEM de uma variável: o próprio conteúdo (começa com -----BEGIN) ou o caminho de um arquivo. */
function lerPem(valor: string | undefined): string | undefined {
  const v = valor?.trim();
  if (!v) return undefined;
  return v.startsWith('-----BEGIN') ? v.replace(/\\n/g, '\n') : readFileSync(v, 'utf8');
}

/**
 * TLS com certificado de cliente (bancos gerenciados que exigem mTLS, ex.: Vertra Cloud): `DB_SSL_CA`, `DB_SSL_CERT` e
 * `DB_SSL_KEY`, cada um com o PEM ou o caminho do arquivo. Sem `DB_SSL_CERT` nada muda (dev, Compose, CI).
 */
export function sslDoAmbiente(env: NodeJS.ProcessEnv = process.env): ConnectionOptions | undefined {
  const cert = lerPem(env.DB_SSL_CERT);
  if (!cert) return undefined;
  return { ca: lerPem(env.DB_SSL_CA), cert, key: lerPem(env.DB_SSL_KEY), rejectUnauthorized: true };
}

/**
 * O `pg` deixa os parâmetros ssl* da URL sobrescreverem o objeto `ssl`; com o TLS vindo do ambiente eles saem da URL
 * (a mesma URL pode ter sslmode=... para outras ferramentas).
 */
function semParametrosSsl(url: string): string {
  try {
    const u = new URL(url);
    for (const chave of [...u.searchParams.keys()]) if (chave.toLowerCase().startsWith('ssl')) u.searchParams.delete(chave);
    return u.toString();
  } catch {
    return url;
  }
}

/** Cria um PrismaClient para uma URL de Postgres (usado também pelos scripts e pelos testes com banco real). */
export function criarPrisma(connectionString: string) {
  const ssl = sslDoAmbiente();
  const adapter = ssl
    ? new PrismaPg({ connectionString: semParametrosSsl(connectionString), ssl })
    : new PrismaPg({ connectionString });
  return new PrismaClient({ adapter });
}

// Sem DATABASE_URL o import não falha (os testes unitários mocam este módulo); o servidor avisa na subida (server.ts).
export const prisma = criarPrisma(process.env.DATABASE_URL ?? 'postgresql://localhost:5432/sweetway');
