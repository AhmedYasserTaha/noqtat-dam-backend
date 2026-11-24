require('./dist/server').main().catch((error) => { console.error(error.message); process.exit(1); });
