const { readConfig } = require('./config/env');

async function main() {
  const config = readConfig();
  const pool = require('./db/pool');
  const { createApp } = require('./app');
  const { migrate } = require('../migrate');
  if (!config.skipMigrations) await migrate(pool);
  const server = createApp(pool).listen(config.port, () => {
    console.log('Server running on http://localhost:' + config.port);
  });
  return server;
}

module.exports = { main };
