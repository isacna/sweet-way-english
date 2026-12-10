# Deploy no Vertra Cloud

Alternativa ao `docker-compose.prod.yml` (VPS). O plano Starter 2 tem 2 GB de RAM e não roda imagens Docker, então:

| Recurso | Vertra | RAM |
|---|---|---|
| `sweetway-db` | PostgreSQL 17 gerenciado (TLS + certificado de cliente obrigatórios) | 1024 MB |
| `sweet-way-english` | app de código (Node 24): backend e frontend no mesmo container | 1024 MB |

Endereço: `https://sweetway.ny2.vertraweb.app`.

## Como sobe

- `package.json` da raiz: o `postinstall` roda `npm ci` em `backend/` e `frontend/` (com devDependencies, por causa do
  `tsc` e do `next build`); `build` primeiro roda `garantir-dependencias.mjs` (a plataforma guarda a instalação em
  cache pelo `package.json` da raiz, então uma dependência nova só em `backend/` ou `frontend/` não seria instalada:
  o script compara o hash de cada `package-lock.json` e roda `npm ci` quando mudou), depois compila o backend e roda `preparar.mjs` (`next build` com
  `BACKEND_URL=http://127.0.0.1:3333` e cópia de `static/` e `public/` para o standalone); `start` roda `iniciar.mjs`.
- `iniciar.mjs`: força `NODE_ENV=production` (a plataforma não deixa definir), grava os certificados do banco num
  diretório temporário, roda `prisma migrate deploy`, o seed quando `SEED_ON_START=1`, e então o backend em
  `127.0.0.1:3333` e o Next em `0.0.0.0:80` (a plataforma define `PORT=80`). Se um dos dois cair, derruba o outro e
  sai com erro.
- O Prisma de runtime (`backend/src/database/client.ts`) usa `DB_SSL_CA/CERT/KEY` no `pg`; o `migrate deploy` (motor
  Rust) recebe a URL com `sslcert` (CA) e `sslidentity` (PKCS#12, gerado com `openssl` a partir do `.crt` e `.key`,
  ou `DB_SSL_P12` em base64).

## Variáveis do app (painel → Config → Variáveis)

| Variável | Valor |
|---|---|
| `DATABASE_URL` | `postgresql://vertracloud:<senha>@<host>:<porta>/vertracloud` (sem parâmetros ssl) |
| `DB_SSL_CA` | `/app/dados/db/certificate-<id>.ca.pem` (o PEM que `get_connection_info` devolve em `ca_pem`) |
| `DB_SSL_CERT` | `/app/dados/db/certificate-<id>.crt` |
| `DB_SSL_KEY` | `/app/dados/db/certificate-<id>.key` |
| `DB_SSL_P12` | `/app/dados/db/certificate-<id>.p12` (sem ele, `iniciar.mjs` tenta gerar com `openssl`) |
| `JWT_SECRET` | 64 hex aleatórios |
| `FRONTEND_URL`, `APP_URL`, `CORS_ORIGIN` | `https://sweetway.ny2.vertraweb.app` |
| `TRUST_PROXY` | `2` (borda do Vertra + rewrite do Next) |
| `UPLOAD_DIR` | `/app/dados/uploads` (fora das pastas de código) |
| `SEED_ON_START` | `1` na primeira subida, depois `0` |
| `SEED_PUBLICAR_CONTEUDO` | `1` (o curso entra publicado) |
| `SEED_DEMO` | `0` |
| `ADMIN_EMAIL`, `ADMIN_SENHA` (mín. 10), `ADMIN_NOME` | admin inicial, criado só se não existir |
| `RESEND_API_KEY`, `EMAIL_FROM` | e-mail (sem eles, redefinição de senha e lembretes não saem) |
| `TURNSTILE_SITE_KEY`, `TURNSTILE_SECRET_KEY` | captcha Cloudflare Turnstile no login, cadastro e "esqueci a senha" (sem elas, desligado) |
| `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY` | lembrete diário por notificação (gere com `npx web-push generate-vapid-keys`; o servidor confere a cada 5 min) |

### Certificados do banco

Ficam como **arquivos** em `/app/dados/db/` (pasta do volume, fora do pacote de código; sobrevive a novos deploys,
testado), e as variáveis `DB_SSL_*` guardam os **caminhos**. Colar o PEM direto na variável do painel não funcionou: as
quebras de linha se perdem (`PEM routines: no start line`). Para enviar: painel → Files → `dados/db`, ou o
`upload_files` do MCP com `dest: dados/db`. Localmente os arquivos ficam em `certs/` (no `.gitignore`; nunca commitar).
Se os certificados forem resetados no painel do banco, envie os novos e reinicie o app.

### Pegadinhas da plataforma

- `NODE_ENV`, `PORT`, `HOST`, `PATH`, `HOME`, `USER`, `SHELL` são reservadas (`FORBIDDEN_KEY`).
- O endereço publicado tem a região: `sweetway.ny2.vertraweb.app`, não `sweetway.vertraweb.app`.
- O MCP só envia pastas dentro do repositório (`PATH_OUTSIDE_ROOT`).
- Nota de variável (`note`) até 50 caracteres.
- `TRUST_PROXY=2` foi conferido: a chave do rate limit é o IP real do visitante, e um `X-Forwarded-For` forjado é
  ignorado.

## Novo deploy

Pelo MCP: `deploy_app` com uma pasta limpa dentro do repositório (ex.: `git archive HEAD` extraído em
`.claude/vertra-pacote`, sem `.env` nem `certs/`). Ou zip pelo painel. O `.vertraignore` lista o que fica de fora. O
próximo start reinstala e recompila (~2 min; o `next build` usa ~950 MB dos 1024). Mudar `BACKEND_PORT` exige build
novo (o rewrite do Next é fixado no build).

## Domínio próprio

O código usa `https://sweetwayenglish.com.br` como URL canônica (sitemap, robots, metadados). Ao ligar o domínio
(painel → Domínios; Starter 2 permite 1), troque `FRONTEND_URL`, `APP_URL` e `CORS_ORIGIN` para ele e reinicie.

## Pendências em relação à VPS

- Lembretes de estudo por e-mail: não há o serviço `lembretes`; falta um agendador para `npm run lembretes:enviar`
  (dentro do `backend/`). O lembrete diário por **notificação** não precisa disso: o próprio backend confere a cada
  5 min (com as chaves VAPID definidas).
- Backup: o serviço `backup` não existe aqui. No plano Starter a Vertra **não** faz backup diário (só a partir do Pro,
  para bancos). Snapshots manuais (painel ou `create_snapshot` do MCP) ficam 30 dias: tire um do banco e um do app
  (que inclui `/app/dados/uploads`) antes de mudanças grandes.
  Backup diário do banco: GitHub Actions → Google Drive, criptografado (`deploy/backup-drive/LEIA-ME.md`).
