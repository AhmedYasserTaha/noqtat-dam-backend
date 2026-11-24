const pool = require('./db');
const { createApp } = require('./app');
const { migrate } = require('./migrate');

if (!process.env.JWT_SECRET) {
  console.error('JWT_SECRET is not set. Copy .env.example to .env and fill it.');
  process.exit(1);
}

async function main() {
  // إضافات فقط (IF NOT EXISTS)، مفيش مسح بيانات. SKIP_MIGRATIONS=1 لو عايز تشغّلها بإيدك: npm run migrate
  if (process.env.SKIP_MIGRATIONS !== '1') await migrate(pool);
  const app = createApp(pool);
  const port = process.env.PORT || 3000;
  app.listen(port, () => {
    console.log('Server running on http://localhost:' + port);
  });
}

main().catch((err) => {
  console.error(err.message);
  process.exit(1);
});
