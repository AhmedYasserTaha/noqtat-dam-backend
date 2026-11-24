import type { Request as HttpRequest } from 'express';
import type { Express, RequestHandler } from 'express';
import { langOf } from '../../i18n/messages';
import type { NotificationsService } from './notifications.service';
import {
  notificationsQuerySchema,
  readNotificationsSchema
} from './notifications.schema';
export function mountNotifications(
  app: Express,
  auth: RequestHandler,
  service: NotificationsService
) {
  app.get(
    '/notifications',
    auth,
    async (
      req: HttpRequest<Record<string, string | string[]>, unknown, unknown>,
      res
    ) => {
      res.json(
        await service.list(
          req.user.id,
          notificationsQuerySchema.parse(req.query),
          langOf(req)
        )
      );
    }
  );
  app.post(
    '/notifications/read',
    auth,
    async (
      req: HttpRequest<Record<string, string | string[]>, unknown, unknown>,
      res
    ) => {
      res.json(
        await service.markRead(
          req.user.id,
          readNotificationsSchema.parse(req.body || {})
        )
      );
    }
  );
}
