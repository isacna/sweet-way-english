#!/usr/bin/env bash
# Backup diário do banco de produção (Vertra Cloud) para uma pasta do Google Drive, rodado pelo GitHub Actions
# (.github/workflows/backup-banco.yml). Passo a passo e restauração: deploy/backup-drive/LEIA-ME.md.
#
#   1. pg_dump (formato custom) com o pg_dump 17 da imagem postgres:17-alpine, pela conexão TLS com certificado de
#      cliente que o banco da Vertra exige;
#   2. confere o arquivo (pg_restore --list) e criptografa com gpg AES-256 (BACKUP_SENHA);
#   3. envia com o rclone para a pasta BACKUP_DRIVE_PASTA do Drive e manda para a lixeira do Drive os backups com
#      mais de BACKUP_RETENCAO_DIAS dias. O rclone usa o escopo drive.file: só enxerga os arquivos que ele criou.
#
# O repositório é público e os logs do Actions também: nada aqui imprime URL, senha, chave, token ou certificado.
# Variáveis: BACKUP_DATABASE_URL, BACKUP_DB_SSL_CA, BACKUP_DB_SSL_CERT, BACKUP_DB_SSL_KEY (conteúdo PEM),
# BACKUP_SENHA, BACKUP_DRIVE_TOKEN (o JSON que `rclone authorize` devolve); opcionais BACKUP_DRIVE_PASTA
# ("Sweet Way Backups"), BACKUP_RETENCAO_DIAS (30), BACKUP_SO_GERAR=1 (gera e confere, sem enviar) e RCLONE
# (comando do rclone; padrão `rclone`). Para testar sem Drive: BACKUP_RCLONE_TIPO=local (grava numa pasta local).
set -euo pipefail
umask 077

log() { echo "[backup $(date -u '+%Y-%m-%d %H:%M:%S') UTC] $*"; }

for v in BACKUP_DATABASE_URL BACKUP_SENHA; do
  [ -n "${!v:-}" ] || { log "falta a variável $v"; exit 1; }
done
if [ "${BACKUP_SO_GERAR:-0}" != "1" ]; then
  for v in BACKUP_DRIVE_TOKEN; do
    [ -n "${!v:-}" ] || { log "falta a variável $v"; exit 1; }
  done
fi

TMP="$(mktemp -d)"
trap 'rm -rf "$TMP"' EXIT
CARIMBO="$(date -u +%Y%m%d-%H%M%S)"
ARQ="sweetway-banco-$CARIMBO.dump"

# Certificados do banco em arquivos (só dono lê); sem eles, conexão sem TLS de cliente (teste local)
SSL_ENV=()
if [ -n "${BACKUP_DB_SSL_CERT:-}" ]; then
  printf '%s\n' "$BACKUP_DB_SSL_CA" > "$TMP/ca.pem"
  printf '%s\n' "$BACKUP_DB_SSL_CERT" > "$TMP/client.crt"
  printf '%s\n' "$BACKUP_DB_SSL_KEY" > "$TMP/client.key"
  chmod 600 "$TMP"/ca.pem "$TMP"/client.*
  # sslmode=require + raiz definida: o libpq confere a CA do servidor (como verify-ca)
  SSL_ENV=(-e PGSSLMODE=require -e PGSSLROOTCERT=/trabalho/ca.pem -e PGSSLCERT=/trabalho/client.crt -e PGSSLKEY=/trabalho/client.key)
fi

# No Linux (runner do Actions) o contêiner roda com o mesmo usuário, para os arquivos ficarem legíveis aqui fora
USUARIO=()
[ "$(uname -s)" = "Linux" ] && USUARIO=(--user "$(id -u):$(id -g)")
# Teste local no Windows (Git Bash): o Docker quer o caminho da pasta no formato do Windows
VOLUME="$TMP"
command -v cygpath >/dev/null 2>&1 && VOLUME="$(cygpath -w "$TMP")"

log "pg_dump..."
docker run --rm ${USUARIO[@]+"${USUARIO[@]}"} --network host -v "$VOLUME:/trabalho" ${SSL_ENV[@]+"${SSL_ENV[@]}"} \
  -e BACKUP_DATABASE_URL postgres:17-alpine \
  sh -c 'pg_dump --format=custom --no-owner --no-privileges --file=/trabalho/'"$ARQ"' "$BACKUP_DATABASE_URL"'

log "conferindo o arquivo..."
TABELAS=$(docker run --rm ${USUARIO[@]+"${USUARIO[@]}"} -v "$VOLUME:/trabalho" postgres:17-alpine \
  pg_restore --list "/trabalho/$ARQ" | grep -c " TABLE DATA " || true)
[ "${TABELAS:-0}" -gt 0 ] || { log "o dump não tem dados de nenhuma tabela"; exit 1; }
log "dump ok: $TABELAS tabelas com dados, $(du -h "$TMP/$ARQ" | cut -f1)"

log "criptografando (gpg AES-256)..."
printf '%s' "$BACKUP_SENHA" | gpg --batch --yes --quiet --pinentry-mode loopback --passphrase-fd 0 \
  --symmetric --cipher-algo AES256 --output "$TMP/$ARQ.gpg" "$TMP/$ARQ"
rm -f "$TMP/$ARQ"

if [ "${BACKUP_SO_GERAR:-0}" = "1" ]; then
  log "BACKUP_SO_GERAR=1: gerado e conferido, nada enviado ($(du -h "$TMP/$ARQ.gpg" | cut -f1))"
  exit 0
fi

# Remote "drive" do rclone definido só por variáveis de ambiente (nenhum arquivo de configuração em disco)
read -r -a RCLONE_CMD <<< "${RCLONE:-rclone}"
# BACKUP_RCLONE_TIPO=local troca o Drive por uma pasta local (só para testar o script)
export RCLONE_CONFIG_DRIVE_TYPE="${BACKUP_RCLONE_TIPO:-drive}" RCLONE_CONFIG_DRIVE_SCOPE=drive.file
export RCLONE_CONFIG_DRIVE_TOKEN="$BACKUP_DRIVE_TOKEN"
PASTA="${BACKUP_DRIVE_PASTA:-Sweet Way Backups}"
RETENCAO="${BACKUP_RETENCAO_DIAS:-30}"

log "enviando para o Google Drive ($PASTA/$ARQ.gpg)..."
ORIGEM="$TMP/$ARQ.gpg"
command -v cygpath >/dev/null 2>&1 && ORIGEM="$(cygpath -w "$ORIGEM")" # teste local no Windows
"${RCLONE_CMD[@]}" copyto "$ORIGEM" "drive:$PASTA/$ARQ.gpg" --stats=0 -q

# Retenção: os backups mais velhos que RETENCAO dias vão para a lixeira do Drive (que se esvazia em 30 dias)
log "removendo backups com mais de $RETENCAO dias..."
"${RCLONE_CMD[@]}" delete "drive:$PASTA" --min-age "${RETENCAO}d" --include "sweetway-banco-*.dump.gpg" --stats=0 -q

log "pronto: $("${RCLONE_CMD[@]}" lsf "drive:$PASTA" --include "sweetway-banco-*.dump.gpg" | wc -l | tr -d ' ') backup(s) na pasta"
