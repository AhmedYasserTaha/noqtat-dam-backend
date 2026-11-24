import type { Request as HttpRequest } from 'express';
import type { Express, RequestHandler } from 'express';
import type { createHomeService } from './home.service';
export function mountHome(
  app: Express,
  auth: RequestHandler,
  service: ReturnType<typeof createHomeService>
) {
  app.get(
    '/home',
    auth,
    async (
      req: HttpRequest<Record<string, string | string[]>, unknown, unknown>,
      res
    ) => {
      res.json(await service.get(req.user));
    }
  );
}
