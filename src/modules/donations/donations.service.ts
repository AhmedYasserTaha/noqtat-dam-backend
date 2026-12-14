import { NotFoundError } from '../../errors';
import { iso } from '../../shared/validation';
import {
  pageMeta,
  pageOffset,
  parsePageNumber
} from '../../shared/pagination';
import type { Lang } from '../../i18n/messages';
import locations = require('../locations/service');
import type { DonationsRepository } from './donations.repository';
import type {
  DonationReceiptRow,
  DonationRow,
  DonationUpdateRow
} from './donations.types';
import type { UploadService } from '../uploads/uploads.service';
import type {
  DonationCreate,
  DonationUpdate,
  donationsQuerySchema
} from './donations.schema';
import type { z } from 'zod';
export interface DonationsDeps {
  repository: DonationsRepository;
  // بيتنده لما حالة جديدة تتنشر. الخطأ هنا مش بيفشّل إنشاء الحالة.
  announce?: (donation: DonationRow) => Promise<void>;
  onTickerChange?: () => void;
  upload: UploadService;
}
export function createDonationsService({
  repository,
  announce,
  onTickerChange,
  upload
}: DonationsDeps) {
  const view = (row: DonationRow, lang: Lang) => ({
    id: row.id,
    title: row.title,
    description: row.description,
    hospitalName: row.hospital_name,
    governorateId: row.governorate_id,
    governorateName:
      locations.describe(row.governorate_id, null).governorate?.[lang] ?? null,
    imageUrl: row.image_url,
    reportImageUrl: row.report_image_url,
    goalAmount: row.goal_amount,
    collectedAmount: row.collected_amount,
    donorsCount: row.donors_count,
    transferLabel: row.transfer_label,
    transferNumber: row.transfer_number,
    transferType: row.transfer_type,
    showInTicker: row.show_in_ticker,
    status: row.status,
    completedAt: iso(row.completed_at),
    createdAt: iso(row.created_at)
  });
  const updateView = (u: DonationUpdateRow) => ({
    id: u.id,
    text: u.text,
    createdAt: iso(u.created_at)
  });
  const receiptView = (r: DonationReceiptRow) => ({
    id: r.id,
    imageUrl: r.image_url,
    createdAt: iso(r.created_at)
  });
  async function need(id: number) {
    const row = await repository.find(id);
    if (!row) throw new NotFoundError('donation not found');
    return row;
  }
  const listItems = async (
    query: z.infer<typeof donationsQuerySchema>,
    lang: Lang,
    status: 'active' | 'completed' | null = null
  ) => {
    const limit = Math.min(Math.max(Number(query.limit) || 20, 1), 100);
    const page = parsePageNumber(query.page);
    const before = query.before === undefined ? undefined : Number(query.before);
    const offset = query.page === undefined ? undefined : pageOffset(page, limit);
    const [rows, total] = await Promise.all([
      repository.list(status, limit, before, offset),
      repository.count(status)
    ]);
    return {
      items: rows.map((r) => view(r, lang)),
      nextBefore: rows.length === limit ? rows.at(-1)!.id : null,
      pagination: pageMeta(total, page, limit)
    };
  };
  return {
    async list(
      query: z.infer<typeof donationsQuerySchema>,
      lang: Lang,
      status: 'active' | 'completed' | null = null
    ) {
      return listItems(query, lang, status);
    },
    async adminList(
      query: z.infer<typeof donationsQuerySchema>,
      lang: Lang,
      status: 'active' | 'completed' | null = null
    ) {
      const result = await listItems(query, lang, status);
      const items = await Promise.all(
        result.items.map(async (item) => ({
          ...item,
          receipts: (await repository.receipts(item.id)).map(receiptView)
        }))
      );
      return { items, nextBefore: result.nextBefore, pagination: result.pagination };
    },
    async get(id: number, lang: Lang, userId?: number) {
      const row = await need(id);
      const mine = userId === undefined ? [] : await repository.receipts(id, userId);
      return {
        ...view(row, lang),
        myReceipt: mine.length ? receiptView(mine[0]!) : null,
        updates: (await repository.updates(id)).map(updateView)
      };
    },
    async addReceipt(id: number, userId: number, dataUrl: string) {
      await need(id);
      const saved = await upload.save(dataUrl);
      return receiptView(await repository.addReceipt(id, userId, saved.url));
    },
    async create(input: DonationCreate, lang: Lang = 'ar') {
      const row = await repository.create(input);
      onTickerChange?.();
      try {
        await announce?.(row);
      } catch (error) {
        console.error('donation announce failed', error);
      }
      return view(row, lang);
    },
    async update(id: number, input: DonationUpdate, lang: Lang = 'ar') {
      const previous = await need(id);
      const row = await repository.update(id, input, previous);
      if (input.status === 'completed' || previous.status === 'completed')
        onTickerChange?.();
      return view(row, lang);
    },
    async remove(id: number) {
      await need(id);
      await repository.remove(id);
      onTickerChange?.();
      return { ok: true };
    },
    async addUpdate(id: number, text: string) {
      await need(id);
      return updateView(await repository.addUpdate(id, text));
    }
  };
}
export type DonationsService = ReturnType<typeof createDonationsService>;
