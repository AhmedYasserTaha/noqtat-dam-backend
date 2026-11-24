import type { Request as HttpRequest } from 'express';
import type { Express } from 'express';
import { governorates, districts } from './service';
export function mountLocations(app: Express) {
  app.get('/locations/governorates', (_req, res) => {
    res.json(governorates);
  });
  app.get(
    '/locations/governorates/:id/districts',
    (
      req: HttpRequest<Record<string, string | string[]>, unknown, unknown>,
      res
    ) => {
      res.json(districts.filter((d) => d.governorateId === req.params.id));
    }
  );
}
