import type { Request as HttpRequest } from 'express';
import type { Express, RequestHandler } from 'express';
import { langOf } from '../../i18n/messages';
import type { DonationsService } from './donations.service';
import type { TickerService } from './ticker.service';
import {
  donationIdSchema,
  donationsQuerySchema,
  tickerQuerySchema
} from './donations.schema';
import { z } from 'zod';
type Req = HttpRequest<Record<string, string | string[]>, unknown, unknown>;
export function mountDonations(
  app: Express,
  auth: RequestHandler,
  service: DonationsService,
  ticker: TickerService
) {
  app.get('/donations', auth, async (req: Req, res) => {
    res.json(
      await service.list(donationsQuerySchema.parse(req.query), langOf(req))
    );
  });
  app.get('/donations/recent-ticker', auth, async (req: Req, res) => {
    const query = tickerQuerySchema.parse(req.query);
    res.json(await ticker.recent(query.limit, langOf(req)));
  });
  app.get('/donations/:id', auth, async (req: Req, res) => {
    res.json(
      await service.get(
        donationIdSchema.parse(req.params).id,
        langOf(req),
        req.user.id
      )
    );
  });
  app.post('/donations/:id/receipt', auth, async (req: Req, res) => {
    const body = z
      .object({ dataUrl: z.string({ error: 'invalid image' }).min(1, 'invalid image') })
      .parse(req.body || {});
    res.status(201).json(
      await service.addReceipt(
        donationIdSchema.parse(req.params).id,
        req.user.id,
        body.dataUrl
      )
    );
  });
}
