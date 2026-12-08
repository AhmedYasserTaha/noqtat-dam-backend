import type { Request as HttpRequest } from 'express';
import type { Express, RequestHandler } from 'express';
import type { AuthService } from './auth.service';
import {
  registerSchema,
  loginSchema,
  forgotSchema,
  resetSchema,
  refreshSchema
} from './auth.schema';
export function mountAuth(
  app: Express,
  limit: RequestHandler,
  service: AuthService
) {
  app.post(
    '/auth/register',
    limit,
    async (
      req: HttpRequest<Record<string, string | string[]>, unknown, unknown>,
      res
    ) => {
      res
        .status(201)
        .json(await service.register(registerSchema.parse(req.body || {})));
    }
  );
  app.post(
    '/auth/login',
    limit,
    async (
      req: HttpRequest<Record<string, string | string[]>, unknown, unknown>,
      res
    ) => {
      res.json(await service.login(loginSchema.parse(req.body || {})));
    }
  );
  app.post(
    '/auth/refresh',
    limit,
    async (
      req: HttpRequest<Record<string, string | string[]>, unknown, unknown>,
      res
    ) => {
      res.json(
        await service.refresh(refreshSchema.parse(req.body || {}).refreshToken)
      );
    }
  );
  app.post(
    '/auth/forgot-password',
    limit,
    async (
      req: HttpRequest<Record<string, string | string[]>, unknown, unknown>,
      res
    ) => {
      res.json(await service.forgot(forgotSchema.parse(req.body || {}).phone));
    }
  );
  app.post(
    '/auth/reset-password',
    limit,
    async (
      req: HttpRequest<Record<string, string | string[]>, unknown, unknown>,
      res
    ) => {
      res.json(await service.reset(resetSchema.parse(req.body || {})));
    }
  );
}
