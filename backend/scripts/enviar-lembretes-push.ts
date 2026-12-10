// Roda uma vez a rodada do lembrete diário por notificação (o servidor já faz isso a cada 5 min).
// Uso: npm run lembretes:push — útil com LEMBRETES_PUSH_AGENDADOR=0 (cron externo) ou para conferir na hora.
// Sai com código 1 se algum envio falhar.
import { prisma } from '../src/database/client.js';
import { logger } from '../src/config/logger.js';
import { enviarLembretesPush, pushConfigurado } from '../src/services/lembretesPush.js';

if (!pushConfigurado()) {
  console.log('Notificações desligadas: defina VAPID_PUBLIC_KEY e VAPID_PRIVATE_KEY.');
  process.exit(0);
}

enviarLembretesPush()
  .then((r) => {
    logger.info(r, `Lembrete diário por notificação: ${r.enviados} enviado(s), ${r.falhas} falha(s)`);
    process.exitCode = r.falhas > 0 ? 1 : 0;
  })
  .catch((err) => {
    logger.error({ err }, 'Falha na rodada do lembrete diário por notificação');
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
