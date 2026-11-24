const express = require('express');
const { authRequired, rateLimit } = require('./modules/auth/security');
const { createTransaction } = require('./db/transaction');
const { createNotifications } = require('./modules/notifications/service');
const { createRequestRepository } = require('./modules/requests/repository');
const { createPostRepository } = require('./modules/posts/repository');
const errorHandler = require('./middleware/error-handler');

function createApp(pool, options = {}) {
  const app = express();
  app.use(express.json({ limit: '50kb' }));
  const q = (sql, params) => pool.query(sql, params);
  const notifications = createNotifications(q, options);
  app.locals.settle = notifications.settle;
  const context = {
    q,
    auth: authRequired(pool),
    authLimit: rateLimit({ windowMs: 15 * 60 * 1000, max: options.authRateMax ?? 10 }),
    transaction: createTransaction(pool),
    ...notifications,
    ...createRequestRepository(q),
    ...createPostRepository(q),
    notReported: (viewerParam) => ' AND p.id NOT IN (SELECT post_id FROM reports WHERE reporter_id = ' + viewerParam + ')',
  };
  require('./modules/admin/routes').mountAdmin(app, pool, options);
  for (const moduleName of ['auth', 'locations', 'users', 'requests', 'posts', 'reports', 'notifications', 'home']) {
    require('./modules/' + moduleName + '/routes')(app, context);
  }
  app.use(errorHandler);
  return app;
}

module.exports = { createApp };
