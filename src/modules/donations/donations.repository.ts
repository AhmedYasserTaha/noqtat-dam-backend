import type { Query } from '../../db/types';
import type {
  DonationReceiptRow,
  DonationRow,
  DonationUpdateRow
} from './donations.types';
import type { DonationCreate, DonationUpdate } from './donations.schema';
export function createDonationsRepository(q: Query) {
  return {
    async list(
      status: 'active' | 'completed' | null,
      limit: number,
      before?: number,
      offset?: number
    ) {
      const params: unknown[] = [];
      const conditions: string[] = [];
      if (status) {
        params.push(status);
        conditions.push('status = $' + params.length);
      }
      if (before !== undefined && Number.isFinite(before)) {
        params.push(before);
        conditions.push('id < $' + params.length);
      }
      const where = conditions.length ? ' WHERE ' + conditions.join(' AND ') : '';
      let tail = ' LIMIT $' + (params.length + 1);
      params.push(limit);
      if (offset !== undefined) {
        tail += ' OFFSET $' + (params.length + 1);
        params.push(offset);
      }
      return (
        await q<DonationRow>(
          'SELECT * FROM donation_cases' + where + ' ORDER BY id DESC' + tail,
          params
        )
      ).rows;
    },
    async count(status: 'active' | 'completed' | null = null) {
      const params: unknown[] = [];
      const where = status ? ' WHERE status = $1' : '';
      if (status) params.push(status);
      return Number(
        (
          await q<{ n: string }>(
            'SELECT count(*) AS n FROM donation_cases' + where,
            params
          )
        ).rows[0]!.n
      );
    },
    async find(id: number) {
      return (
        await q<DonationRow>('SELECT * FROM donation_cases WHERE id = $1', [id])
      ).rows[0];
    },
    async create(input: DonationCreate) {
      return (
        await q<DonationRow>(
          'INSERT INTO donation_cases (title,description,hospital_name,governorate_id,image_url,report_image_url,goal_amount,transfer_label,transfer_number,transfer_type,show_in_ticker) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11) RETURNING *',
          [
            input.title,
            input.description,
            input.hospitalName,
            input.governorateId,
            input.imageUrl,
            input.reportImageUrl,
            input.goalAmount,
            input.transferLabel,
            input.transferNumber,
            input.transferType,
            input.showInTicker
          ]
        )
      ).rows[0]!;
    },
    async update(id: number, input: DonationUpdate, previous: DonationRow) {
      const completedAt =
        input.status === 'completed'
          ? (previous.completed_at ?? new Date())
          : null;
      return (
        await q<DonationRow>(
          'UPDATE donation_cases SET title=$2,description=$3,hospital_name=$4,governorate_id=$5,image_url=$6,report_image_url=$7,goal_amount=$8,transfer_label=$9,transfer_number=$10,transfer_type=$11,collected_amount=$12,donors_count=$13,status=$14,completed_at=$15,show_in_ticker=$16,updated_at=now() WHERE id=$1 RETURNING *',
          [
            id,
            input.title,
            input.description,
            input.hospitalName,
            input.governorateId,
            input.imageUrl,
            input.reportImageUrl,
            input.goalAmount,
            input.transferLabel,
            input.transferNumber,
            input.transferType,
            input.collectedAmount,
            input.donorsCount,
            input.status,
            completedAt,
            input.showInTicker
          ]
        )
      ).rows[0]!;
    },
    async remove(id: number) {
      return (await q('DELETE FROM donation_cases WHERE id = $1', [id]))
        .rowCount;
    },
    async updates(id: number) {
      return (
        await q<DonationUpdateRow>(
          'SELECT * FROM donation_updates WHERE case_id = $1 ORDER BY id DESC LIMIT 50',
          [id]
        )
      ).rows;
    },
    async addUpdate(id: number, text: string) {
      await q('UPDATE donation_cases SET updated_at=now() WHERE id=$1', [id]);
      return (
        await q<DonationUpdateRow>(
          'INSERT INTO donation_updates (case_id,text) VALUES ($1,$2) RETURNING *',
          [id, text]
        )
      ).rows[0]!;
    },
    async addReceipt(donationId: number, userId: number, imageUrl: string) {
      return (
        await q<DonationReceiptRow>(
          'INSERT INTO donation_receipts (donation_id,user_id,image_url) VALUES ($1,$2,$3) RETURNING *',
          [donationId, userId, imageUrl]
        )
      ).rows[0]!;
    },
    async receipts(donationId: number, userId?: number) {
      const params: unknown[] = [donationId];
      const where = userId === undefined ? '' : ' AND user_id = $2';
      if (userId !== undefined) params.push(userId);
      return (
        await q<DonationReceiptRow>(
          'SELECT * FROM donation_receipts WHERE donation_id = $1' +
            where +
            ' ORDER BY id DESC LIMIT 50',
          params
        )
      ).rows;
    }
  };
}
export type DonationsRepository = ReturnType<typeof createDonationsRepository>;
