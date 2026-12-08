import type { Query } from '../../db/types';
import type { HospitalRow } from './hospitals.types';
export function createHospitalsRepository(q: Query) {
  return {
    async list(governorateId: string, districtId?: string, page?: { limit: number; offset: number }) {
      const params: unknown[] = [governorateId];
      let where = 'governorate_id = $1 AND is_active = true';
      if (districtId) {
        params.push(districtId);
        where += ' AND district_id = $2';
      }
      return (
        await q<HospitalRow>(
          'SELECT * FROM hospitals WHERE ' + where + ' ORDER BY name_ar, id' + (page ? ' LIMIT ' + (page.limit + 1) + ' OFFSET ' + page.offset : ''),
          params
        )
      ).rows;
    },
    async count(governorateId: string, districtId?: string) {
      const params: unknown[] = [governorateId];
      let where = 'governorate_id = $1 AND is_active = true';
      if (districtId) {
        params.push(districtId);
        where += ' AND district_id = $2';
      }
      return Number(
        (
          await q<{ n: string }>(
            'SELECT count(*) AS n FROM hospitals WHERE ' + where,
            params
          )
        ).rows[0]!.n
      );
    },
    async byIds(ids: number[]) {
      if (!ids.length) return [];
      return (
        await q<HospitalRow>(
          'SELECT * FROM hospitals WHERE id IN (' +
            ids.map((_, i) => '$' + (i + 1)).join(',') +
            ')',
          ids
        )
      ).rows;
    }
  };
}
export type HospitalsRepository = ReturnType<typeof createHospitalsRepository>;
