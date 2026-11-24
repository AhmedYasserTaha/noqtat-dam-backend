import type { Request as HttpRequest } from 'express';
import type { Express, RequestHandler } from 'express';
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
    '/me/notifications',
    auth,
    async (
      req: HttpRequest<Record<string, string | string[]>, unknown, unknown>,
      res
    ) => {
      res.json(
        await service.list(
          req.user.id,
          notificationsQuerySchema.parse(req.query)
        )
      );
    }
  );
  app.post(
    '/me/notifications/read',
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
