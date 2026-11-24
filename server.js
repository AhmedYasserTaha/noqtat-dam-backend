// Preserve npm start and existing deployment entry points.
require('./src/server').main().catch((err) => {
  console.error(err.message);
  process.exit(1);
});
