const { migrate } = require('./dist/db/migrate');
module.exports = { migrate };
if (require.main === module) require('./dist/db/migrate-cli');
