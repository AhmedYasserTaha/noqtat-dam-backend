import type { Request as HttpRequest } from 'express';
import express from 'express';
import path from 'node:path';
import type { Express, RequestHandler } from 'express';
import type { AdminService } from './admin.service';
import { adminLoginSchema, adminQuerySchema } from './admin.schema';
import type { ContentService } from '../content/content.service';
import { contentSchema } from '../content/content.schema';
export function mountAdmin(
  app: Express,
  auth: RequestHandler,
  limit: RequestHandler,
  service: AdminService,
  content: ContentService
) {
  const router = express.Router();
  router.use((_req, res, next) => {
    res.set('Cache-Control', 'no-store');
    next();
  });
  router.post(
    '/login',
    limit,
    async (
      req: HttpRequest<Record<string, string | string[]>, unknown, unknown>,
      res
    ) => {
      res.json(await service.login(adminLoginSchema.parse(req.body || {})));
    }
  );
  router.use(auth, (req, _res, next) => {
    service.authorize(req.user);
    next();
  });
  router.get(
    '/profile',
    (
      req: HttpRequest<Record<string, string | string[]>, unknown, unknown>,
      res
    ) => {
      res.json({ name: req.user.name });
    }
  );
  router.get('/stats', async (_req, res) => {
    res.json(await service.stats());
  });
  router.get('/content/:slug', async (req, res) => {
    res.json(await content.read(String(req.params.slug)));
  });
  router.put('/content/:slug', async (req, res) => {
    res.json(await content.save(String(req.params.slug), contentSchema.parse(req.body)));
  });
  for (const kind of ['users', 'requests', 'posts'] as const)
    router.get(
      '/' + kind,
      async (
        req: HttpRequest<Record<string, string | string[]>, unknown, unknown>,
        res
      ) => {
        res.json(
          await service.list(
            kind,
            adminQuerySchema.parse(
              kind === 'requests' ? req.query : { ...req.query, status: 'all' }
            )
          )
        );
      }
    );
  app.use('/admin/api', router);
  app.use(
    '/admin',
    (_req, res, next) => {
      res.set(
        'Content-Security-Policy',
        "default-src 'self'; script-src 'self'; style-src 'self'; object-src 'none'; frame-ancestors 'none'; base-uri 'self'"
      );
      res.set('X-Content-Type-Options', 'nosniff');
      next();
    },
    express.static(path.join(__dirname, '../../../admin-ui'))
  );
}
