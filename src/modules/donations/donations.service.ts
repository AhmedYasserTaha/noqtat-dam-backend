import { NotFoundError } from '../../errors';
import { iso } from '../../shared/validation';
import type { Lang } from '../../i18n/messages';
import locations = require('../locations/service');
import type { DonationsRepository } from './donations.repository';
import type { DonationRow, DonationUpdateRow } from './donations.types';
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
}
export function createDonationsService({ repository, announce }: DonationsDeps) {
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
    status: row.status,
    completedAt: iso(row.completed_at),
    createdAt: iso(row.created_at)
  });
  const updateView = (u: DonationUpdateRow) => ({
    id: u.id,
    text: u.text,
    createdAt: iso(u.created_at)
  });
  async function need(id: number) {
    const row = await repository.find(id);
    if (!row) throw new NotFoundError('donation not found');
    return row;
  }
  return {
    async list(
      query: z.infer<typeof donationsQuerySchema>,
      lang: Lang,
      status: 'active' | 'completed' | null = null
    ) {
      const limit = Math.min(Math.max(Number(query.limit) || 50, 1), 100);
      return {
        items: (await repository.list(status, limit)).map((r) => view(r, lang))
      };
    },
    async get(id: number, lang: Lang) {
      const row = await need(id);
      return {
        ...view(row, lang),
        updates: (await repository.updates(id)).map(updateView)
      };
    },
    async create(input: DonationCreate, lang: Lang = 'ar') {
      const row = await repository.create(input);
      try {
        await announce?.(row);
      } catch (error) {
        console.error('donation announce failed', error);
      }
      return view(row, lang);
    },
    async update(id: number, input: DonationUpdate, lang: Lang = 'ar') {
      const previous = await need(id);
      return view(await repository.update(id, input, previous), lang);
    },
    async remove(id: number) {
      await need(id);
      await repository.remove(id);
      return { ok: true };
    },
    async addUpdate(id: number, text: string) {
      await need(id);
      return updateView(await repository.addUpdate(id, text));
    }
  };
}
export type DonationsService = ReturnType<typeof createDonationsService>;
