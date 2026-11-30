import type { Request as HttpRequest } from 'express';
import type { Express, RequestHandler } from 'express';
import { langOf } from '../../i18n/messages';
import type { DonationsService } from './donations.service';
import { donationIdSchema, donationsQuerySchema } from './donations.schema';
type Req = HttpRequest<Record<string, string | string[]>, unknown, unknown>;
export function mountDonations(
  app: Express,
  auth: RequestHandler,
  service: DonationsService
) {
  app.get('/donations', auth, async (req: Req, res) => {
    res.json(
      await service.list(donationsQuerySchema.parse(req.query), langOf(req))
    );
  });
  app.get('/donations/:id', auth, async (req: Req, res) => {
    res.json(
      await service.get(donationIdSchema.parse(req.params).id, langOf(req))
    );
  });
}
