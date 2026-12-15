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
import { z } from 'zod';
import type { TickerSettingsService } from '../donations/ticker-settings.service';
import { parseTickerSources } from '../donations/ticker-settings.service';
import {
  districtCreateSchema,
  districtUpdateSchema,
  governorateCreateSchema,
  governorateUpdateSchema,
  type LocationsService
} from '../locations/locations.service';
import {
  hospitalBodySchema,
  type HospitalsService
} from '../hospitals/hospitals.service';
import { NotFoundError } from '../../errors';
import type { ContactService } from '../contact/contact.service';
import { contactAdminQuerySchema, contactIdSchema, contactReplySchema } from '../contact/contact.schema';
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
    locations?: LocationsService;
    hospitals?: HospitalsService;
    tickerSettings?: TickerSettingsService;
    invalidateTicker?: () => void;
    contact?: ContactService;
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
  if (options?.tickerSettings) {
    const ticker = options.tickerSettings;
    const tickerSchema = z.object({
      enabled: z.boolean({ error: 'invalid ticker enabled' }).optional(),
      limit: z.number({ error: 'invalid ticker limit' }).int('invalid ticker limit').min(1, 'invalid ticker limit').max(25, 'invalid ticker limit').optional(),
      source: z
        .string({ error: 'invalid ticker source' })
        .refine((v) => parseTickerSources(v) !== null, { message: 'invalid ticker source' })
        .optional(),
      sources: z
        .array(z.enum(['pledges', 'donations', 'posts'], { error: 'invalid ticker source' }))
        .min(1, 'invalid ticker source')
        .optional()
    }).refine((v) => v.enabled !== undefined || v.limit !== undefined || v.source !== undefined || v.sources !== undefined, { message: 'nothing to update' });
    router.get('/ticker-settings', async (_req, res) => {
      res.json(await ticker.get());
    });
    router.patch('/ticker-settings', async (req, res) => {
      const body = tickerSchema.parse(req.body || {});
      const saved = await ticker.update(body);
      options.invalidateTicker?.();
      res.json(saved);
    });
  }
  if (options?.locations) {
    const loc = options.locations;
    router.get('/locations/governorates', async (_req, res) => {
      res.json({ items: await loc.adminListGovernorates() });
    });
    router.post('/locations/governorates', async (req, res) => {
      res
        .status(201)
        .json(
          await loc.createGovernorate(
            governorateCreateSchema.parse(req.body || {})
          )
        );
    });
    router.put('/locations/governorates/:id', async (req, res) => {
      res.json(
        await loc.updateGovernorate(
          String(req.params.id),
          governorateUpdateSchema.parse(req.body || {})
        )
      );
    });
    router.delete('/locations/governorates/:id', async (req, res) => {
      res.json(await loc.deleteGovernorate(String(req.params.id)));
    });
    router.get('/locations/governorates/:id/districts', async (req, res) => {
      res.json({ items: await loc.listDistricts(String(req.params.id)) });
    });
    router.post('/locations/districts', async (req, res) => {
      res
        .status(201)
        .json(
          await loc.createDistrict(districtCreateSchema.parse(req.body || {}))
        );
    });
    router.put('/locations/districts/:id', async (req, res) => {
      res.json(
        await loc.updateDistrict(
          String(req.params.id),
          districtUpdateSchema.parse(req.body || {})
        )
      );
    });
    router.delete('/locations/districts/:id', async (req, res) => {
      res.json(await loc.deleteDistrict(String(req.params.id)));
    });
  }
  if (options?.hospitals) {
    const hosp = options.hospitals;
    router.get('/hospitals', async (req, res) => {
      const governorateId =
        typeof req.query.governorateId === 'string' && req.query.governorateId
          ? req.query.governorateId
          : undefined;
      const districtId =
        typeof req.query.districtId === 'string' && req.query.districtId
          ? req.query.districtId
          : undefined;
      res.json({ items: await hosp.adminList(governorateId, districtId) });
    });
    router.post('/hospitals', async (req, res) => {
      res
        .status(201)
        .json(await hosp.create(hospitalBodySchema.parse(req.body || {})));
    });
    router.put('/hospitals/:id', async (req, res) => {
      const id = donationIdSchema.parse(req.params).id;
      res.json(
        await hosp.update(id, hospitalBodySchema.parse(req.body || {}))
      );
    });
    router.delete('/hospitals/:id', async (req, res) => {
      const id = donationIdSchema.parse(req.params).id;
      res.json(await hosp.remove(id));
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
  if (options?.contact) {
    const contact = options.contact;
    router.get('/contact/unread-count', async (_req, res) => {
      res.json(await contact.unreadCount());
    });
    router.get('/contact', async (req, res) => {
      const q = contactAdminQuerySchema.parse(req.query || {});
      res.json(await contact.adminList(q.status, q.search));
    });
    router.patch('/contact/:id/read', async (req, res) => {
      const id = contactIdSchema.parse(req.params).id;
      res.json(await contact.markRead(id));
    });
    router.patch('/contact/:id/reply', async (req, res) => {
      const id = contactIdSchema.parse(req.params).id;
      const body = contactReplySchema.parse(req.body || {});
      res.json(await contact.reply(id, body));
    });
  }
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
        "default-src 'self'; script-src 'self'; style-src 'self' https://fonts.googleapis.com; font-src 'self' https://fonts.gstatic.com; object-src 'none'; frame-ancestors 'none'; base-uri 'self'"
      );
      res.set('X-Content-Type-Options', 'nosniff');
      next();
    },
    express.static(path.join(__dirname, '../../../admin-ui'))
  );
}

