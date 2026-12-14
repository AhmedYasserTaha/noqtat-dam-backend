import type { Request as HttpRequest } from 'express';
import type { Express, RequestHandler, Request } from 'express';
import {
  requestBodySchema,
  requestUpdateSchema,
  requestQuerySchema,
  mineQuerySchema,
  pageQuerySchema,
  myPledgesQuerySchema,
  idSchema,
  pledgeSchema
} from './requests.schema';
import type { RequestsService } from './requests.service';
export function mountRequests(
  app: Express,
  auth: RequestHandler,
  service: RequestsService
) {
  app.get('/pledges/mine', auth, async (
    req: HttpRequest<Record<string, string | string[]>, unknown, unknown>,
    res
  ) => {
    res.json(await service.myPledges(myPledgesQuerySchema.parse(req.query), req.user));
  });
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
        await service.mine(
          mineQuerySchema.parse(req.query).tab,
          req.user,
          mineQuerySchema.parse(req.query)
        )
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
      res.json(
        await service.pledges(
          idSchema.parse(req.params).id,
          req.user,
          pageQuerySchema.parse(req.query)
        )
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
      const body = pledgeSchema.parse(req.body || {});
      res.json(
        await service.changePledge(
          idSchema.parse(req.params).id,
          body.status,
          req.user,
          body.showInTicker
        )
      );
    }
  );
}
