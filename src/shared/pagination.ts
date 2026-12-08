// ترقيم الصفحات للقوائم المحدودة (offset مخفي ورا cursor مبهم).
// من غير limit ولا cursor بترجع الشكل القديم، فالعملاء القدام يفضلوا شغالين.
import { ValidationError } from '../errors';

export const DEFAULT_PAGE = 20;
export const MAX_PAGE = 50;

export interface PaginationMeta {
  page: number;
  limit: number;
  total: number;
  pages: number;
}

export function parsePageNumber(value: unknown, fallback = 1) {
  if (value === undefined) return fallback;
  if (typeof value !== 'string' || !/^\d+$/.test(value) || Number(value) < 1) {
    throw new ValidationError('invalid page');
  }
  return Number(value);
}

export function pageMeta(
  total: number,
  page: number,
  limit: number
): PaginationMeta {
  return {
    page,
    limit,
    total,
    pages: Math.max(1, Math.ceil(total / limit))
  };
}

export function pageOffset(page: number, limit: number) {
  return (page - 1) * limit;
}

export interface PageInput {
  limit?: unknown;
  cursor?: unknown;
  page?: unknown;
}
export interface Page {
  limit: number;
  offset: number;
  page: number;
}
export interface Paged<T> {
  items: T[];
  nextCursor: string | null;
  hasMore: boolean;
  pagination?: PaginationMeta;
}

export const wantsPage = (input: PageInput) =>
  input.limit !== undefined ||
  input.cursor !== undefined ||
  input.page !== undefined;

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
  const rawLimit = input.limit;
  if (
    rawLimit !== undefined &&
    !(typeof rawLimit === 'string' && /^\d{1,4}$/.test(rawLimit))
  )
    throw new ValidationError('invalid limit');
  const limit = Math.min(
    Math.max(rawLimit === undefined ? DEFAULT_PAGE : Number(rawLimit), 1),
    MAX_PAGE
  );
  if (input.page !== undefined) {
    const page = parsePageNumber(input.page);
    return { limit, offset: pageOffset(page, limit), page };
  }
  const offset = decodeCursor(input.cursor);
  return { limit, offset, page: Math.floor(offset / limit) + 1 };
}
// rows لازم تكون اتجابت بـ limit + 1 علشان نعرف في صفحة بعدها ولا لأ.
export function toPaged<T>(rows: T[], page: Page, total?: number): Paged<T> {
  const hasMore = rows.length > page.limit;
  const out: Paged<T> = {
    items: hasMore ? rows.slice(0, page.limit) : rows,
    nextCursor: hasMore ? encodeCursor(page.offset + page.limit) : null,
    hasMore
  };
  if (total !== undefined) out.pagination = pageMeta(total, page.page, page.limit);
  return out;
}
