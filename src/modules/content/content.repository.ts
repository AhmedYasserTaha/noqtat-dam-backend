import type { Query } from '../../db/types';
import type { ContentInput } from './content.schema';
export function createContentRepository(q: Query) {
 return {
 async find(slug: string) { return (await q<{ document: ContentInput; version: string }>('SELECT document, version FROM content_documents WHERE slug=$1', [slug])).rows[0]; },
 async save(slug: string, document: ContentInput, version: string) { await q('INSERT INTO content_documents (slug, document, version) VALUES ($1,$2,$3) ON CONFLICT (slug) DO UPDATE SET document=EXCLUDED.document, version=EXCLUDED.version, updated_at=now()', [slug, JSON.stringify(document), version]); }
 };
}
