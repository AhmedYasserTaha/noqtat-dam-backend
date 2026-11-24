import type { Express } from 'express';
import { NotFoundError } from '../../errors';
import { langOf } from '../../i18n/messages';
import { CONTENT, CONTENT_VERSION, DRAFT_NOTICE } from './content.data';

type Slug = keyof typeof CONTENT;
const SLUGS = Object.keys(CONTENT) as Slug[];

// صفحات عامة (من غير تسجيل دخول): الخصوصية، الشروط، الأسئلة الشائعة، عن التطبيق.
export function mountContent(app: Express) {
  app.get('/content', (req, res) => {
    const lang = langOf(req);
    res.json({
      lang,
      version: CONTENT_VERSION,
      items: SLUGS.map((slug) => ({
        slug,
        title: CONTENT[slug].title[lang],
        isDraft: CONTENT[slug].draft
      }))
    });
  });
  app.get('/content/:slug', (req, res) => {
    const slug = String(req.params.slug) as Slug;
    if (!SLUGS.includes(slug)) throw new NotFoundError('content not found');
    const lang = langOf(req);
    const doc = CONTENT[slug];
    res.json({
      slug,
      lang,
      version: CONTENT_VERSION,
      title: doc.title[lang],
      isDraft: doc.draft,
      notice: doc.draft ? DRAFT_NOTICE[lang] : null,
      sections: doc.sections.map((s) => ({
        id: s.id,
        heading: s.heading[lang],
        body: s.body[lang]
      }))
    });
  });
}
