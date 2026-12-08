import type { Express, RequestHandler } from 'express';
import { z } from 'zod';
import type { HospitalsService } from './hospitals.service';
const querySchema = z.object({
  governorateId: z.string({ error: 'governorateId is required' }).min(1),
  districtId: z.string().min(1).optional(),
  limit: z.string().optional(),
  cursor: z.string().optional(),
  page: z.string().optional()
});
export function mountHospitals(
  app: Express,
  auth: RequestHandler,
  service: HospitalsService
) {
  app.get('/hospitals', auth, async (req, res) => {
    const q = querySchema.parse(req.query);
    res.json(await service.list(q.governorateId, q.districtId, q));
  });
}
