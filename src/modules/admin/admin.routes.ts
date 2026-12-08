import type { Request as HttpRequest } from 'express';
import express from 'express';
import path from 'node:path';
import type { Express, RequestHandler } from 'express';
import type { AdminService } from './admin.service';
import { adminLoginSchema, adminQuerySchema } from './admin.schema';
import type { ContentService } from '../content/content.service';
import { contentSchema } from '../content/content.schema';
import type { DonationsService } from '../donations/donations.service';
import {
  donationCreateSchema,
  donationIdSchema,
  donationUpdateNoteSchema,
  donationUpdateSchema,
  donationsQuerySchema
} from '../donations/donations.schema';
import { langOf } from '../../i18n/messages';
import { verifyAdminToken } from '../auth/security';
import type { UserRow } from '../users/users.types';
import {
  appConfigUpdateSchema,
  type AppConfigService
} from '../app-config/app-config.service';
import { NotFoundError } from '../../errors';
export function mountAdmin(
  app: Express,
  auth: RequestHandler,
  limit: RequestHandler,
  service: AdminService,
  content: ContentService,
  donations: DonationsService,
  uploadDir: string,
  options?: {
    appConfig?: AppConfigService;
    deleteUser?: (id: number) => Promise<boolean>;
  }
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
  router.use((req, res, next) => {
    const header = req.headers.authorization || '';
    const [scheme, token] = header.split(' ');
    if (scheme === 'Bearer' && token) {
      const admin = verifyAdminToken(token);
      if (admin) {
        req.user = { id: 0, name: admin.name } as UserRow;
        return next();
      }
    }
    return auth(req, res, (err) => {
      if (err) return next(err);
      try {
        service.authorize(req.user);
        next();
      } catch (e) {
        next(e);
      }
    });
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
  if (options?.appConfig) {
    const cfg = options.appConfig;
    router.get('/force-update', async (_req, res) => {
      res.json(await cfg.get());
    });
    router.put('/force-update', async (req, res) => {
      res.json(await cfg.update(appConfigUpdateSchema.parse(req.body || {})));
    });
    router.get('/app-config', async (_req, res) => {
      res.json(await cfg.get());
    });
    router.put('/app-config', async (req, res) => {
      res.json(await cfg.update(appConfigUpdateSchema.parse(req.body || {})));
    });
  }
  if (options?.deleteUser) {
    const removeUser = options.deleteUser;
    router.delete('/users/:id', async (req, res) => {
      const id = donationIdSchema.parse(req.params).id;
      const deleted = await removeUser(id);
      if (!deleted) throw new NotFoundError('unknown user');
      res.json({ ok: true });
    });
  }
  router.get('/content/:slug', async (req, res) => {
    res.json(await content.read(String(req.params.slug)));
  });
  router.put('/content/:slug', async (req, res) => {
    res.json(await content.save(String(req.params.slug), contentSchema.parse(req.body)));
  });
  router.get('/donations', async (req: HttpRequest<Record<string, string | string[]>, unknown, unknown>, res) => {
    res.json(await donations.adminList(donationsQuerySchema.parse(req.query), langOf(req)));
  });
  router.post('/donations', async (req: HttpRequest<Record<string, string | string[]>, unknown, unknown>, res) => {
    res.status(201).json(await donations.create(donationCreateSchema.parse(req.body || {}), langOf(req)));
  });
  router.get('/donations/:id', async (req: HttpRequest<Record<string, string | string[]>, unknown, unknown>, res) => {
    res.json(await donations.get(donationIdSchema.parse(req.params).id, langOf(req)));
  });
  router.put('/donations/:id', async (req: HttpRequest<Record<string, string | string[]>, unknown, unknown>, res) => {
    res.json(await donations.update(donationIdSchema.parse(req.params).id, donationUpdateSchema.parse(req.body || {}), langOf(req)));
  });
  router.delete('/donations/:id', async (req: HttpRequest<Record<string, string | string[]>, unknown, unknown>, res) => {
    res.json(await donations.remove(donationIdSchema.parse(req.params).id));
  });
  router.post('/donations/:id/updates', async (req: HttpRequest<Record<string, string | string[]>, unknown, unknown>, res) => {
    res.status(201).json(await donations.addUpdate(donationIdSchema.parse(req.params).id, donationUpdateNoteSchema.parse(req.body || {}).text));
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
  app.use('/admin/uploads', express.static(uploadDir));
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
