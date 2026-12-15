// بيشغّل ملفات migrations/*.sql اللي لسه متشغلتش، بالترتيب. كلها إضافات (IF NOT EXISTS)
// ومحدش بيمسح بيانات. كل ملف في transaction، واللي اتشغل بيتسجل في schema_migrations.
import fs from 'node:fs';
import path from 'node:path';
import type { Database } from './types';

const DIR = path.join(__dirname, '../../migrations');
const BASE_SCHEMA = path.join(__dirname, '../../schema.sql');

export async function migrate(
  pool: Database,
  log: (message: string) => void = console.log
) {
  try {
    await pool.query('SELECT 1 FROM users LIMIT 0');
  } catch {
    const baseSql = fs.readFileSync(BASE_SCHEMA, 'utf8');
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      await client.query(baseSql);
      await client.query('COMMIT');
      log('base schema applied: schema.sql');
    } catch (err) {
      await client.query('ROLLBACK').catch(() => {});
      throw new Error(
        'base schema failed: ' +
          (err instanceof Error ? err.message : String(err))
      );
    } finally {
      client.release();
    }
  }
  let rows: { name: string }[];
  try {
    rows = (
      await pool.query<{ name: string }>('SELECT name FROM schema_migrations')
    ).rows;
  } catch {
    await pool.query(
      'CREATE TABLE IF NOT EXISTS schema_migrations (name TEXT PRIMARY KEY, applied_at TIMESTAMPTZ NOT NULL DEFAULT now())'
    );
    rows = [];
  }
  const done = new Set(rows.map((r) => r.name));
  const files = fs
    .readdirSync(DIR)
    .filter((f) => f.endsWith('.sql'))
    .sort();
  const applied: string[] = [];
  for (const file of files) {
    if (done.has(file)) continue;
    const sql = fs.readFileSync(path.join(DIR, file), 'utf8');
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      await client.query(sql);
      await client.query('INSERT INTO schema_migrations (name) VALUES ($1)', [
        file
      ]);
      await client.query('COMMIT');
      applied.push(file);
      log('migration applied: ' + file);
    } catch (err) {
      await client.query('ROLLBACK').catch(() => {});
      throw new Error(
        'migration ' +
          file +
          ' failed: ' +
          (err instanceof Error ? err.message : String(err))
      );
    } finally {
      client.release();
    }
  }
  return applied;
}
