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

  const events = require('./events').createEvents();
  app.locals.settle = async () => { await events.settle();  };
  const users = require('./modules/users/users.service').createUsersService(require('./modules/users/users.repository').createUsersRepository(q));
  const notifications = require('./modules/notifications/notifications.service').createNotificationsService(require('./modules/notifications/notifications.repository').createNotificationsRepository(q),users,options.push !== undefined ? options.push : require('./services/push').createPush());
  require('./modules/notifications/notifications.routes').mountNotifications(app,authRequired(pool),notifications);
  const reports = require('./modules/reports/reports.service').createReportsService(require('./modules/reports/reports.repository').createReportsRepository(q));
  const requestService = require('./modules/requests/requests.service').createRequestsService({ repository: require('./modules/requests/requests.repository').createRequestsRepository(q), users, events, transaction: createTransaction(pool), hiddenIds: reports.hiddenIds, removeReports: reports.removeForPost, removeNotifications: notifications.removeForPost });
  require('./modules/notifications/listeners').registerNotificationListeners(events, users, notifications.notify);
  const postsService = require('./modules/posts/posts.service').createPostsService({ repository: require('./modules/posts/posts.repository').createPostsRepository(q), users, transaction: createTransaction(pool), hiddenIds: reports.hiddenIds, removeReports: reports.removeForPost });
  require('./modules/posts/posts.routes').mountPosts(app, authRequired(pool), postsService);
  require('./modules/requests/requests.routes').mountRequests(app, authRequired(pool), requestService);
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
  for (const moduleName of ['auth', 'locations', 'users', 'reports', 'home']) {
    require('./modules/' + moduleName + '/routes')(app, context);
  }
  app.use(errorHandler);
  return app;
}

module.exports = { createApp };
