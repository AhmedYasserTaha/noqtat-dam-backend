import express from 'express';
import path from 'node:path';
import type { Database, Query } from './db/types';
import { createTransaction } from './db/transaction';
import { createEvents } from './events';
import { authRequired, rateLimit } from './modules/auth/security';
import errorHandler = require('./middleware/error-handler');
import { createUsersRepository } from './modules/users/users.repository';
import { createUsersService } from './modules/users/users.service';
import { createAuthRepository } from './modules/auth/auth.repository';
import {
  createAuthService,
  type AuthService
} from './modules/auth/auth.service';
import { createRequestsRepository } from './modules/requests/requests.repository';
import {
  createRequestsService,
  type RequestsService
} from './modules/requests/requests.service';
import { createPostsRepository } from './modules/posts/posts.repository';
import {
  createPostsService,
  type PostsService
} from './modules/posts/posts.service';
import { createHospitalsRepository } from './modules/hospitals/hospitals.repository';
import { createHospitalsService } from './modules/hospitals/hospitals.service';
import { mountHospitals } from './modules/hospitals/hospitals.routes';
import { createReportsRepository } from './modules/reports/reports.repository';
import { createReportsService } from './modules/reports/reports.service';
import { createNotificationsRepository } from './modules/notifications/notifications.repository';
import { createNotificationsService } from './modules/notifications/notifications.service';
import { registerNotificationListeners } from './modules/notifications/listeners';
import { createAdminRepository } from './modules/admin/admin.repository';
import { createAdminService } from './modules/admin/admin.service';
import { createHomeService } from './modules/home/home.service';
import { mountAuth } from './modules/auth/auth.routes';
import { mountRequests } from './modules/requests/requests.routes';
import { mountPosts } from './modules/posts/posts.routes';
import { mountUsers } from './modules/users/users.routes';
import { mountReports } from './modules/reports/reports.routes';
import { mountNotifications } from './modules/notifications/notifications.routes';
import { mountAdmin } from './modules/admin/admin.routes';
import { mountHome } from './modules/home/home.routes';
import { mountLocations } from './modules/locations/locations.routes';
import { createLocationsService } from './modules/locations/locations.service';
import { createFollowupsRepository } from './modules/followups/followups.repository';
import { createFollowupsService } from './modules/followups/followups.service';
import { mountContent } from './modules/content/content.routes';
import { createContentService } from './modules/content/content.service';
import { createContentRepository } from './modules/content/content.repository';
import { createDonationsRepository } from './modules/donations/donations.repository';
import { createDonationsService } from './modules/donations/donations.service';
import { createTickerService } from './modules/donations/ticker.service';
import { createTickerSettingsService } from './modules/donations/ticker-settings.service';
import { mountDonations } from './modules/donations/donations.routes';
import { mountMeta } from './modules/meta/meta.routes';
import { createAppConfigService } from './modules/app-config/app-config.service';
import { errorBody, langOf } from './i18n/messages';
import { createPush, type PushSender } from './services/push';
import { createUploadService } from './modules/uploads/uploads.service';
import { createContactRepository } from './modules/contact/contact.repository';
import { createContactService } from './modules/contact/contact.service';
import { mountContact } from './modules/contact/contact.routes';
export interface AppOptions {
  authRateMax?: number;
  push?: PushSender | null;
}
export function createApp(pool: Database, options: AppOptions = {}) {
  const app = express();
  app.use(express.json({ limit: '8mb' }));
  const q: Query = pool.query.bind(pool);
  const transaction = createTransaction(pool);
  const events = createEvents();
  app.locals.settle = events.settle;
  const tickerSettings = createTickerSettingsService(q);
  const ticker = createTickerService(q, tickerSettings);
  let requests: RequestsService;
  let posts: PostsService;
  let authentication: AuthService;
  const uploadDir =
    process.env.UPLOAD_DIR || path.join(process.cwd(), 'data', 'uploads');
  const upload = createUploadService(uploadDir);
  const users = createUsersService(createUsersRepository(q), {
    transaction,
    upload,
    invalidateResets: (id, query) => authentication.invalidateResets(id, query),
    donations: (id, input) => requests.donations(id, input),
    cleanup: async (id, query) => {
      await notifications.cleanupUser(id, query);
      await reports.cleanupUser(id, query);
      await requests.cleanupUser(id, query);
      await posts.cleanupUser(id, query);
      await authentication.cleanupUser(id, query);
    }
  });
  authentication = createAuthService(createAuthRepository(q), {
    users,
    transaction
  });
  const reports = createReportsService(
    createReportsRepository(q),
    async (id) => (await requests.find(id)) || (await posts.find(id))
  );
  const notifications = createNotificationsService(
    createNotificationsRepository(q),
    users,
    options.push !== undefined ? options.push : createPush()
  );
  const hospitals = createHospitalsService(createHospitalsRepository(q));
  requests = createRequestsService({
    repository: createRequestsRepository(q),
    users,
    hospitals,
    events,
    transaction,
    hiddenIds: reports.hiddenIds,
    removeReports: reports.removeForPost,
    removeNotifications: notifications.removeForPost,
    invalidateTicker: ticker.invalidate
  });
  posts = createPostsService({
    repository: createPostsRepository(q),
    users,
    transaction,
    hiddenIds: reports.hiddenIds,
    removeReports: reports.removeForPost
  });
  registerNotificationListeners(events, users, notifications.notify);
  const followups = createFollowupsService(
    createFollowupsRepository(q),
    requests,
    notifications.notify
  );
  app.locals.runFollowups = followups.run;
  const auth = authRequired(users);
  const limit = rateLimit({
    windowMs: 15 * 60 * 1000,
    max: options.authRateMax ?? 10
  });
  mountAuth(app, limit, authentication);
  const locationsService = createLocationsService(q);
  void locationsService.ensureSeeded();
  mountLocations(app, locationsService);
  const content = createContentService(createContentRepository(q));
  mountContent(app, content);
  const appConfig = createAppConfigService(q);
  mountMeta(app, appConfig);
  const donations = createDonationsService({
    repository: createDonationsRepository(q),
    upload,
    onTickerChange: ticker.invalidate,
    announce: async (donation) => {
      await notifications.notify(await users.notifiableIds(), {
        type: 'new_donation',
        postId: null,
        params: { key: 'new_donation', donationTitle: donation.title, hospitalName: donation.hospital_name },
        title: 'حالة تبرع جديدة: ' + donation.title,
        body: donation.hospital_name + '. افتح صفحة التبرعات للتفاصيل.'
      });
    }
  });
  mountDonations(app, auth, donations, ticker);
  const contact = createContactService({
    repository: createContactRepository(q),
    upload,
    notifications
  });
  mountContact(app, auth, contact);
  mountHospitals(app, auth, hospitals);
  mountUsers(app, auth, users, (id) => notifications.unread(id));
  mountRequests(app, auth, requests);
  mountPosts(app, auth, posts);
  mountReports(app, auth, reports);
  mountNotifications(app, auth, notifications);
  mountAdmin(
    app,
    auth,
    rateLimit({ windowMs: 15 * 60 * 1000, max: options.authRateMax ?? 10 }),
    createAdminService(createAdminRepository(users, requests, posts), users),
    content,
    donations,
    uploadDir,
    {
      appConfig,
      locations: locationsService,
      hospitals,
      tickerSettings,
      invalidateTicker: ticker.invalidate,
      contact,
      deleteUser: async (id) => {
        const existing = await users.find(id);
        if (!existing) return false;
        await users.remove(id);
        return true;
      }
    }
  );
  mountHome(app, auth, createHomeService());
  app.get('/health', (_req, res) => {
    res.json({ ok: true });
  });
  app.use((req, res) => {
    res.status(404).json(errorBody('route not found', 404, langOf(req)));
  });
  app.use(errorHandler);
  return app;
}

