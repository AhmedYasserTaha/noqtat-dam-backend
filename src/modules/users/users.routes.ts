import type { Request as HttpRequest } from 'express';
import type { Express, RequestHandler } from 'express';
import type { UsersService } from './users.service';
import { profileSchema, changePasswordSchema } from './users.schema';
export function mountUsers(
  app: Express,
  auth: RequestHandler,
  service: UsersService
) {
  app.get(
    '/me',
    auth,
    (
      req: HttpRequest<Record<string, string | string[]>, unknown, unknown>,
      res
    ) => {
      res.json(service.me(req.user));
    }
  );
  app.patch(
    '/me',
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
    '/me/change-password',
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
    '/me/donations',
    auth,
    async (
      req: HttpRequest<Record<string, string | string[]>, unknown, unknown>,
      res
    ) => {
      res.json(await service.donations(req.user.id));
    }
  );
  app.delete(
    '/me',
    auth,
    async (
      req: HttpRequest<Record<string, string | string[]>, unknown, unknown>,
      res
    ) => {
      res.json(await service.remove(req.user.id));
    }
  );
}
