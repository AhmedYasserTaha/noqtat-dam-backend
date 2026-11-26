import type { Express } from 'express';
import { langOf } from '../../i18n/messages';
import type { ContentService } from './content.service';
export function mountContent(app: Express, service: ContentService) {
 app.get('/content', async (req, res) => { res.json(await service.list(langOf(req))); });
 app.get('/content/:slug', async (req, res) => { res.json(await service.get(String(req.params.slug), langOf(req))); });
}
