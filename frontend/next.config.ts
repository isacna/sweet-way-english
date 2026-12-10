import type { NextConfig } from "next";

/**
 * Backend para onde o Next repassa `/api/*` (só no servidor; o navegador sempre chama `/api` relativo).
 * Atenção: os `rewrites` são resolvidos no `next build` (vão para o routes-manifest), então mudar `BACKEND_URL`
 * exige um build novo — no Docker ele é um build arg. Em produção o Caddy manda `/api/*` direto ao backend e este
 * rewrite fica só como reserva.
 */
const backendUrl = (process.env.BACKEND_URL ?? "http://localhost:3333").replace(/\/$/, "");

/** Hosts extras que podem abrir o `next dev` (ex.: o IP do computador na rede, para testar no celular). */
const origensDev = (process.env.ALLOWED_DEV_ORIGINS ?? "10.0.50.175,192.168.18.200")
  .split(",")
  .map((o) => o.trim())
  .filter(Boolean);

const producao = process.env.NODE_ENV === "production";

/**
 * Cabeçalhos de segurança de todas as páginas (a API já tem os do helmet no backend).
 * CSP: só o próprio site, mais o que as páginas usam de fora: vídeos do YouTube nas lições, mídia HTTPS das lições
 * (o editor aceita arquivo de áudio/vídeo por URL), PDFs mostrados como blob: e o captcha da Cloudflare (Turnstile).
 * `script-src 'unsafe-inline'`: o Next põe scripts inline na página (hidratação, tema inicial, JSON-LD); sem nonce,
 * não há como tirar. `frame-ancestors 'none'` impede que outro site embuta o nosso (clickjacking).
 */
const csp = [
  "default-src 'self'",
  `script-src 'self' 'unsafe-inline' https://challenges.cloudflare.com${producao ? "" : " 'unsafe-eval'"}`,
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob: https:",
  "media-src 'self' data: blob: https:",
  "font-src 'self' data:",
  "connect-src 'self' https://challenges.cloudflare.com",
  "frame-src 'self' blob: https://www.youtube.com https://www.youtube-nocookie.com https://challenges.cloudflare.com",
  "worker-src 'self' blob:",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'",
  // Sem upgrade-insecure-requests: quebraria o acesso por http (CI atrás do Caddy local, rede da escola). No site
  // publicado o HSTS abaixo já obriga HTTPS.
].join("; ");

const cabecalhosSeguranca = [
  { key: "Content-Security-Policy", value: csp },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  // Nada no site usa câmera, microfone ou localização
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=(), payment=()" },
  // HTTPS obrigatório por 1 ano (só em produção: em dev o site roda em http na rede local)
  ...(producao ? [{ key: "Strict-Transport-Security", value: "max-age=31536000; includeSubDomains" }] : []),
];

const nextConfig: NextConfig = {
  output: "standalone",
  typescript: {
    // No Vertra Cloud (1 GB) a checagem de tipos do `next build` estoura a memória; lá o build roda com
    // NEXT_SEM_CHECAGEM_TIPOS=1 (deploy/vertra/preparar.mjs). Os tipos continuam checados no CI (`tsc --noEmit`).
    ignoreBuildErrors: process.env.NEXT_SEM_CHECAGEM_TIPOS === "1",
  },
  allowedDevOrigins: ["localhost", "127.0.0.1", ...origensDev],
  experimental: {
    // O Next copia o corpo de toda requisição (por causa do proxy.ts) e corta o que passar deste limite (10 MB por
    // padrão) — inclusive no repasse do rewrite. Uploads vão até UPLOAD_MAX_MB (10 MB) + a sobra do multipart.
    proxyClientMaxBodySize: "25mb",
  },
  async headers() {
    return [{ source: "/:path*", headers: cabecalhosSeguranca }];
  },
  async rewrites() {
    return [{ source: "/api/:path*", destination: `${backendUrl}/api/:path*` }];
  },
};

export default nextConfig;
