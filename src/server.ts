import { config } from './config/env';
import pool = require('./db/pool');
import { createApp } from './app';
import { migrate } from './db/migrate';
export async function main() {
  if (config.SKIP_MIGRATIONS !== '1') await migrate(pool);
  const server = createApp(pool).listen(config.PORT, () =>
    console.log('Server running on http://localhost:' + config.PORT)
  );
  return server;
}
if (require.main === module)
  main().catch((error: unknown) => {
    console.error(error instanceof Error ? error.message : String(error));
    process.exit(1);
  });
