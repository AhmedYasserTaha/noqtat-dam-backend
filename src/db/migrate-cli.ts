import pool = require('./pool');
import { migrate } from './migrate';
migrate(pool)
  .then(() => pool.end())
  .catch((error: unknown) => {
    console.error(error instanceof Error ? error.message : String(error));
    process.exit(1);
  });
