import type { Request as HttpRequest } from 'express';
import type { Express } from 'express';
import { governorates, districts } from './service';
import { parsePage, toPaged, wantsPage } from '../../shared/pagination';
export function mountLocations(app: Express) {
  app.get('/locations/governorates', (req, res) => {
    if (!wantsPage(req.query)) return res.json(governorates);
    const page = parsePage(req.query);
    res.json(
      toPaged(
        governorates.slice(page.offset, page.offset + page.limit + 1),
        page,
        governorates.length
      )
    );
  });
  app.get(
    '/locations/governorates/:id/districts',
    (
      req: HttpRequest<Record<string, string | string[]>, unknown, unknown>,
      res
    ) => {
      const rows = districts.filter((d) => d.governorateId === req.params.id);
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
