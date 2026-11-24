// ترقيم الصفحات للقوائم المحدودة (offset مخفي ورا cursor مبهم).
// من غير limit ولا cursor بترجع الشكل القديم، فالعملاء القدام يفضلوا شغالين.
import { ValidationError } from '../errors';

export const DEFAULT_PAGE = 20;
export const MAX_PAGE = 50;

export interface PageInput {
  limit?: unknown;
  cursor?: unknown;
}
export interface Page {
  limit: number;
  offset: number;
}
export interface Paged<T> {
  items: T[];
  nextCursor: string | null;
  hasMore: boolean;
}

export const wantsPage = (input: PageInput) =>
  input.limit !== undefined || input.cursor !== undefined;

export function encodeCursor(offset: number) {
  return Buffer.from('o:' + offset).toString('base64url');
}
export function decodeCursor(cursor: unknown): number {
  if (cursor === undefined || cursor === '') return 0;
  const m =
    typeof cursor === 'string'
      ? /^o:(\d{1,9})$/.exec(Buffer.from(cursor, 'base64url').toString())
      : null;
  if (!m) throw new ValidationError('invalid cursor');
  return Number(m[1]);
}
export function parsePage(input: PageInput): Page {
  const raw = input.limit;
  if (raw !== undefined && !(typeof raw === 'string' && /^\d{1,4}$/.test(raw)))
    throw new ValidationError('invalid limit');
  const limit = Math.min(
    Math.max(raw === undefined ? DEFAULT_PAGE : Number(raw), 1),
    MAX_PAGE
  );
  return { limit, offset: decodeCursor(input.cursor) };
}
// rows لازم تكون اتجابت بـ limit + 1 علشان نعرف في صفحة بعدها ولا لأ.
export function toPaged<T>(rows: T[], page: Page): Paged<T> {
  const hasMore = rows.length > page.limit;
  return {
    items: hasMore ? rows.slice(0, page.limit) : rows,
    nextCursor: hasMore ? encodeCursor(page.offset + page.limit) : null,
    hasMore
  };
}
