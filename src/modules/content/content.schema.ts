import { z } from 'zod';
export const contentSlugSchema = z.enum(['privacy', 'terms', 'faq', 'about']);
const localized = z.object({ ar: z.string().trim().min(1).max(10000), en: z.string().trim().min(1).max(10000) });
export const contentSchema = z.object({ draft: z.boolean(), title: localized, sections: z.array(z.object({ id: z.string().regex(/^[a-zA-Z0-9_-]+$/).max(80), heading: localized, body: localized })).min(1).max(40) }).refine(doc => new Set(doc.sections.map(s => s.id)).size === doc.sections.length, 'invalid input');
export type ContentInput = z.infer<typeof contentSchema>;
