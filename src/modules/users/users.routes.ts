import type { Request as HttpRequest } from 'express';
import type { Express, RequestHandler } from 'express';
import type { UsersService } from './users.service';
import {
  profileSchema,
  changePasswordSchema,
  fcmTokenSchema
} from './users.schema';
import { pageQuerySchema } from '../requests/requests.schema';
export function mountUsers(
  app: Express,
  auth: RequestHandler,
  service: UsersService,
  unread: (userId: number) => Promise<number>
) {
  app.patch(
    '/fcm-token',
    auth,
    async (
      req: HttpRequest<Record<string, string | string[]>, unknown, unknown>,
      res
    ) => {
      res.json(
        await service.updateFcmToken(
          fcmTokenSchema.parse(req.body || {}),
          req.user
        )
      );
    }
  );
  app.get(
    '/profile',
    auth,
    async (
      req: HttpRequest<Record<string, string | string[]>, unknown, unknown>,
      res
    ) => {
      res.json({
        ...service.me(req.user),
        unreadNotifications: await unread(req.user.id)
      });
    }
  );
  app.patch(
    '/profile',
    auth,
    async (
      req: HttpRequest<Record<string, string | string[]>, unknown, unknown>,
      res
    ) => {
      res.json(
        await service.update(profileSchema.parse(req.body || {}), req.user)
      );
    }
  );
  app.post(
    '/profile/change-password',
    auth,
    async (
      req: HttpRequest<Record<string, string | string[]>, unknown, unknown>,
      res
    ) => {
      res.json(
        await service.changePassword(
          changePasswordSchema.parse(req.body || {}),
          req.user
        )
      );
    }
  );
  app.get(
    '/profile/donations',
    auth,
    async (
      req: HttpRequest<Record<string, string | string[]>, unknown, unknown>,
      res
    ) => {
      res.json(await service.donations(req.user.id, pageQuerySchema.parse(req.query)));
    }
  );
  app.delete(
    '/profile',
    auth,
    async (
      req: HttpRequest<Record<string, string | string[]>, unknown, unknown>,
      res
    ) => {
      res.json(await service.remove(req.user.id));
    }
  );
}
