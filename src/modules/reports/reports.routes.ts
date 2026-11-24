import type { Request as HttpRequest } from 'express';
import type { Express, RequestHandler } from 'express';
import type { createReportsService } from './reports.service';
import { reportSchema } from './reports.schema';
import { idSchema } from '../requests/requests.schema';
export function mountReports(
  app: Express,
  auth: RequestHandler,
  service: ReturnType<typeof createReportsService>
) {
  const handler: RequestHandler = async (
    req: HttpRequest<Record<string, string | string[]>, unknown, unknown>,
    res
  ) => {
    const result = await service.report(
      idSchema.parse(req.params).id,
      req.user.id,
      reportSchema.parse(req.body || {})
    );
    res.status(result.existing ? 200 : 201).json({ ok: true });
  };
  app.post('/posts/:id/report', auth, handler);
  app.post('/requests/:id/report', auth, handler);
}
