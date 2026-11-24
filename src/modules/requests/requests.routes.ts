import type { Request as HttpRequest } from 'express';
import type { Express, RequestHandler, Request } from 'express';
import {
  confirmBodySchema,
  requestBodySchema,
  requestUpdateSchema,
  requestQuerySchema,
  mineQuerySchema,
  idSchema,
  pledgeSchema
} from './requests.schema';
import type { RequestsService } from './requests.service';
export function mountRequests(
  app: Express,
  auth: RequestHandler,
  service: RequestsService
) {
  app.post(
    '/requests',
    auth,
    async (req: Request<Record<string, never>, unknown, unknown>, res) => {
      res
        .status(201)
        .json(
          await service.create(
            requestBodySchema.parse(req.body || {}),
            req.user
          )
        );
    }
  );
  app.get(
    '/requests',
    auth,
    async (
      req: HttpRequest<Record<string, string | string[]>, unknown, unknown>,
      res
    ) => {
      res.json(
        await service.list(requestQuerySchema.parse(req.query), req.user)
      );
    }
  );
  app.get(
    '/requests/mine',
    auth,
    async (
      req: HttpRequest<Record<string, string | string[]>, unknown, unknown>,
      res
    ) => {
      res.json(
        await service.mine(mineQuerySchema.parse(req.query).tab, req.user)
      );
    }
  );
  app.get(
    '/requests/:id',
    auth,
    async (
      req: HttpRequest<Record<string, string | string[]>, unknown, unknown>,
      res
    ) => {
      res.json(await service.get(idSchema.parse(req.params).id, req.user));
    }
  );
  app.patch(
    '/requests/:id',
    auth,
    async (
      req: HttpRequest<Record<string, string | string[]>, unknown, unknown>,
      res
    ) => {
      res.json(
        await service.update(
          idSchema.parse(req.params).id,
          requestUpdateSchema.parse(req.body || {}),
          req.user
        )
      );
    }
  );
  app.delete(
    '/requests/:id',
    auth,
    async (
      req: HttpRequest<Record<string, string | string[]>, unknown, unknown>,
      res
    ) => {
      res.json(await service.remove(idSchema.parse(req.params).id, req.user));
    }
  );
  app.get(
    '/requests/:id/pledges',
    auth,
    async (
      req: HttpRequest<Record<string, string | string[]>, unknown, unknown>,
      res
    ) => {
      res.json(await service.pledges(idSchema.parse(req.params).id, req.user));
    }
  );
  app.post(
    '/requests/:id/pledges/:donorId/confirm',
    auth,
    async (
      req: HttpRequest<Record<string, string | string[]>, unknown, unknown>,
      res
    ) => {
      const { id, donorId } = req.params as Record<string, string>;
      const { countMode } = confirmBodySchema.parse(req.body || {});
      res.json(
        await service.confirmDonation(id!, donorId!, req.user, countMode)
      );
    }
  );
  app.post(
    '/requests/:id/pledge',
    auth,
    async (
      req: HttpRequest<Record<string, string | string[]>, unknown, unknown>,
      res
    ) => {
      res
        .status(201)
        .json(await service.pledge(idSchema.parse(req.params).id, req.user));
    }
  );
  app.patch(
    '/requests/:id/pledge',
    auth,
    async (
      req: HttpRequest<Record<string, string | string[]>, unknown, unknown>,
      res
    ) => {
      res.json(
        await service.changePledge(
          idSchema.parse(req.params).id,
          pledgeSchema.parse(req.body || {}).status,
          req.user
        )
      );
    }
  );
}
