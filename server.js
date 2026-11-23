const pool = require('./db');
const { createApp } = require('./app');

if (!process.env.JWT_SECRET) {
  console.error('JWT_SECRET is not set. Copy .env.example to .env and fill it.');
  process.exit(1);
}

const app = createApp(pool);
const port = process.env.PORT || 3000;
app.listen(port, () => {
  console.log('Server running on http://localhost:' + port);
});
