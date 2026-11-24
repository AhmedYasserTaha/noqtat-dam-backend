// بيشغّل ملفات migrations/*.sql اللي لسه متشغلتش، بالترتيب. كلها إضافات (IF NOT EXISTS)
// ومحدش بيمسح بيانات. كل ملف في transaction، واللي اتشغل بيتسجل في schema_migrations.
const fs = require('node:fs');
const path = require('node:path');

const DIR = path.join(__dirname, 'migrations');

async function migrate(pool, log = console.log) {
  let rows;
  try {
    rows = (await pool.query('SELECT name FROM schema_migrations')).rows;
  } catch {
    await pool.query(
      'CREATE TABLE IF NOT EXISTS schema_migrations (name TEXT PRIMARY KEY, applied_at TIMESTAMPTZ NOT NULL DEFAULT now())'
    );
    rows = [];
  }
  const done = new Set(rows.map((r) => r.name));
  const files = fs.readdirSync(DIR).filter((f) => f.endsWith('.sql')).sort();
  const applied = [];
  for (const file of files) {
    if (done.has(file)) continue;
    const sql = fs.readFileSync(path.join(DIR, file), 'utf8');
    const client = typeof pool.connect === 'function' ? await pool.connect() : pool;
    try {
      await client.query('BEGIN');
      await client.query(sql);
      await client.query('INSERT INTO schema_migrations (name) VALUES ($1)', [file]);
      await client.query('COMMIT');
      applied.push(file);
      log('migration applied: ' + file);
    } catch (err) {
      await client.query('ROLLBACK').catch(() => {});
      throw new Error('migration ' + file + ' failed: ' + err.message);
    } finally {
      if (client !== pool && client.release) client.release();
    }
  }
  return applied;
}

module.exports = { migrate };

if (require.main === module) {
  const pool = require('./db');
  migrate(pool)
    .then((a) => { console.log(a.length ? 'done' : 'nothing to apply'); return pool.end(); })
    .catch((err) => { console.error(err.message); process.exit(1); });
}
