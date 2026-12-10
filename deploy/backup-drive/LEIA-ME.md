# Backup diário do banco → Google Drive

No plano Starter, a Vertra Cloud não faz backup diário (só a partir do Pro, para bancos). Este backup roda fora
dela: todo dia às **03:30 (Brasília)** o GitHub Actions (`.github/workflows/backup-banco.yml`) executa
`deploy/backup-drive/backup.sh`, que

1. faz o `pg_dump` do banco de produção (pg_dump 17, conexão TLS com o certificado de cliente da Vertra);
2. confere o arquivo e o **criptografa com gpg (AES-256)** usando a senha `BACKUP_SENHA`;
3. envia para a pasta **"Sweet Way Backups"** do seu Google Drive e manda para a lixeira do Drive os backups com
   mais de 30 dias.

O repositório é público: o arquivo nunca fica no GitHub e o script não imprime credenciais no log. O rclone usa o
escopo `drive.file`: ele só enxerga os arquivos que ele mesmo criou, não o resto do seu Drive.

**Não cobre os arquivos enviados** (entregas, materiais, logo), que ficam no disco do app. Para eles, tire um
snapshot do app na Vertra antes de mudanças grandes (eles ficam 30 dias).

## Configurar (uma vez)

São 6 segredos em GitHub → repositório → Settings → Secrets and variables → Actions → New repository secret
(ou `gh secret set NOME`):

| Segredo | O que é |
|---|---|
| `BACKUP_DATABASE_URL` | a mesma `DATABASE_URL` do app na Vertra |
| `BACKUP_DB_SSL_CA` | conteúdo do arquivo `.ca.pem` do banco (o mesmo de `DB_SSL_CA`) |
| `BACKUP_DB_SSL_CERT` | conteúdo do `.crt` do cliente (o mesmo de `DB_SSL_CERT`) |
| `BACKUP_DB_SSL_KEY` | conteúdo do `.key` do cliente (o mesmo de `DB_SSL_KEY`) |
| `BACKUP_SENHA` | uma senha longa para criptografar os backups. **Guarde-a fora do computador** (gerenciador de senhas): sem ela, nenhum backup abre |
| `BACKUP_DRIVE_TOKEN` | a autorização do Google Drive (abaixo) |

### Autorização do Google Drive

No seu computador, com o rclone instalado (`winget install Rclone.Rclone`), rode:

```bash
rclone authorize "drive" "eyJzY29wZSI6ImRyaXZlLmZpbGUifQ"
```

(o texto no fim é `{"scope":"drive.file"}` em base64, sem o `==` final, que o rclone recusa: pede acesso só aos arquivos criados pelo rclone)

O navegador abre: entre com a conta Google onde os backups devem ficar e permita. O terminal mostra um bloco
`{"access_token":...}`: copie **o JSON inteiro** (de `{` até `}`) para o segredo `BACKUP_DRIVE_TOKEN`. O rclone
renova o acesso sozinho; se um dia você revogar o acesso no Google, gere de novo.

### Testar

GitHub → Actions → "Backup do banco (Vertra → Google Drive)" → Run workflow. Em ~1 minuto o arquivo
`sweetway-banco-AAAAMMDD-HHMMSS.dump.gpg` aparece na pasta "Sweet Way Backups" do Drive. Se faltar algum segredo, o
job termina com um aviso dizendo qual.

## Restaurar

1. Baixe o `.dump.gpg` do Drive.
2. Descriptografe: `gpg -d sweetway-banco-....dump.gpg > banco.dump` (pede a `BACKUP_SENHA`).
3. Confira: `docker run --rm -v "$PWD:/t" postgres:17-alpine pg_restore --list /t/banco.dump | head`.
4. Para restaurar num banco (um banco novo/vazio de preferência; restaurar por cima do de produção apaga os dados
   atuais):
   `pg_restore --clean --if-exists --no-owner --no-privileges -d "<URL do banco>" banco.dump`
   Com o banco da Vertra, passe também os certificados (`PGSSLMODE=require PGSSLROOTCERT=ca.pem PGSSLCERT=client.crt
   PGSSLKEY=client.key`).

Teste do próprio script sem Drive (gera, criptografa e grava numa pasta local):
`BACKUP_RCLONE_TIPO=local BACKUP_DRIVE_TOKEN='{}' BACKUP_DATABASE_URL=... BACKUP_SENHA=... bash deploy/backup-drive/backup.sh`.
