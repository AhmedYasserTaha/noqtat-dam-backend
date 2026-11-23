const pool = require('./db');
const { createApp } = require('./app');

const app = createApp(pool);
const port = process.env.PORT || 3000;
app.listen(port, () => {
  console.log('Server running on http://localhost:' + port);
});
