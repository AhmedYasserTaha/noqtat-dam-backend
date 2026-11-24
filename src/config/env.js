// Validate runtime settings at startup, without exposing secrets in logs.
function readConfig(env = process.env) {
  if (!env.JWT_SECRET) throw new Error('JWT_SECRET is not set. Copy .env.example to .env and fill it.');
  if (!env.DATABASE_URL) throw new Error('DATABASE_URL is not set.');
  const port = Number(env.PORT || 3000);
  if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error('PORT must be an integer between 1 and 65535.');
  return { port, skipMigrations: env.SKIP_MIGRATIONS === '1' };
}
module.exports = { readConfig };
