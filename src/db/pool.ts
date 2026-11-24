import { Pool } from 'pg';
import { config } from '../config/env';
const pool = new Pool({ connectionString: config.DATABASE_URL });
export = pool;
