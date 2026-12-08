import type { Request as HttpRequest } from 'express';
import type { Express } from 'express';
import { governorates, districts } from './service';
import type { LocationsService } from './locations.service';
import { parsePage, toPaged, wantsPage } from '../../shared/pagination';

export function mountLocations(app: Express, service?: LocationsService) {
  app.get('/locations/governorates', async (req, res) => {
    const rows = service ? await service.listGovernorates() : governorates;
    if (!wantsPage(req.query)) return res.json(rows);
    const page = parsePage(req.query);
    res.json(
      toPaged(
        rows.slice(page.offset, page.offset + page.limit + 1),
        page,
        rows.length
      )
    );
  });
  app.get(
    '/locations/governorates/:id/districts',
    async (
      req: HttpRequest<Record<string, string | string[]>, unknown, unknown>,
      res
    ) => {
      const govId = String(req.params.id);
      const rows = service
        ? await service.listDistricts(govId)
        : districts.filter((d) => d.governorateId === govId);
      if (!wantsPage(req.query)) return res.json(rows);
      const page = parsePage(req.query);
      res.json(
        toPaged(
          rows.slice(page.offset, page.offset + page.limit + 1),
          page,
          rows.length
        )
      );
    }
  );
}
