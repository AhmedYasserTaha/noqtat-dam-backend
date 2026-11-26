import { CONTENT, CONTENT_VERSION, DRAFT_NOTICE } from './content.data';
import type { Lang } from '../../i18n/messages';
import { contentSlugSchema, type ContentInput } from './content.schema';
import { NotFoundError } from '../../errors';
import type { createContentRepository } from './content.repository';
export function createContentService(repository: ReturnType<typeof createContentRepository>) {
 async function read(slug: string) {
 const parsed = contentSlugSchema.safeParse(slug);
 if (!parsed.success) throw new NotFoundError('content not found');
 const saved = await repository.find(parsed.data);
 return { slug: parsed.data, document: saved?.document ?? CONTENT[parsed.data], version: saved?.version ?? CONTENT_VERSION };
 }
 return { read,
 async list(lang: Lang) { const docs = await Promise.all(contentSlugSchema.options.map(read)); return { lang, version: docs.map(d => d.version).sort().at(-1)!, items: docs.map(d => ({ slug: d.slug, title: d.document.title[lang], isDraft: d.document.draft })) }; },
 async get(slug: string, lang: Lang) { const { document: doc, version } = await read(slug); return { slug, lang, version, title: doc.title[lang], isDraft: doc.draft, notice: doc.draft ? DRAFT_NOTICE[lang] : null, sections: doc.sections.map(s => ({ id: s.id, heading: s.heading[lang], body: s.body[lang] })) }; },
 async save(slug: string, document: ContentInput) { await read(slug); const version = new Date().toISOString(); await repository.save(slug, document, version); return { slug, document, version }; }
 };
}
export type ContentService = ReturnType<typeof createContentService>;
