import type { Request as HttpRequest } from 'express';
import type { Express, RequestHandler } from 'express';
import type { ContactService } from './contact.service';
import { contactCreateSchema } from './contact.schema';

type Req = HttpRequest<Record<string, string | string[]>, unknown, unknown>;

export function mountContact(app: Express, auth: RequestHandler, service: ContactService) {
  app.post('/contact', auth, async (req: Req, res) => {
    const body = contactCreateSchema.parse(req.body || {});
    const item = await service.create(req.user.id, body);
    res.status(201).json(item);
  });

  app.get('/contact/mine', auth, async (req: Req, res) => {
    res.json(await service.mine(req.user.id));
  });
}
