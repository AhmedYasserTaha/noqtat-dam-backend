import { config } from './config/env';
import pool = require('./db/pool');
import { createApp } from './app';
import { migrate } from './db/migrate';
export async function main() {
  if (config.SKIP_MIGRATIONS !== '1') await migrate(pool);
  const app = createApp(pool);
  const server = app.listen(config.PORT, () =>
    console.log('Server running on http://localhost:' + config.PORT)
  );
  // تذكيرات المتابعة لأصحاب الطلبات. FOLLOWUP_INTERVAL_MINUTES=0 بيوقفها.
  const every = config.FOLLOWUP_INTERVAL_MINUTES;
  if (every > 0) {
    const timer = setInterval(
      () =>
        (app.locals.runFollowups as () => Promise<number>)().catch(
          (error: unknown) =>
            console.error(
              'followups failed',
              error instanceof Error ? error.message : String(error)
            )
        ),
      every * 60 * 1000
    );
    timer.unref();
    server.on('close', () => clearInterval(timer));
  }
  return server;
}
if (require.main === module)
  main().catch((error: unknown) => {
    console.error(error instanceof Error ? error.message || error : String(error));
    process.exit(1);
  });
