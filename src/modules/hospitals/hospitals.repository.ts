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
    },
    async adminList(governorateId?: string, districtId?: string) {
      const params: unknown[] = [];
      const conds: string[] = [];
      if (governorateId) {
        params.push(governorateId);
        conds.push('governorate_id = $' + params.length);
      }
      if (districtId) {
        params.push(districtId);
        conds.push('district_id = $' + params.length);
      }
      const where = conds.length ? ' WHERE ' + conds.join(' AND ') : '';
      return (
        await q<HospitalRow>(
          'SELECT * FROM hospitals' + where + ' ORDER BY name_ar, id',
          params
        )
      ).rows;
    },
    async create(data: {
      name_ar: string;
      name_en: string | null;
      governorate_id: string;
      district_id: string | null;
      latitude: number;
      longitude: number;
      is_active: boolean;
      verified_at: Date | null;
    }) {
      return (
        await q<HospitalRow>(
          `INSERT INTO hospitals (name_ar, name_en, governorate_id, district_id, latitude, longitude, source, source_ref, is_active, verified_at)
           VALUES ($1, $2, $3, $4, $5, $6, 'admin', NULL, $7, $8)
           RETURNING *`,
          [
            data.name_ar,
            data.name_en,
            data.governorate_id,
            data.district_id,
            data.latitude,
            data.longitude,
            data.is_active,
            data.verified_at
          ]
        )
      ).rows[0]!;
    },
    async update(
      id: number,
      data: {
        name_ar: string;
        name_en: string | null;
        governorate_id: string;
        district_id: string | null;
        latitude: number;
        longitude: number;
        is_active: boolean;
        verified_at: Date | null;
      }
    ) {
      return (
        (
          await q<HospitalRow>(
            `UPDATE hospitals
             SET name_ar = $2, name_en = $3, governorate_id = $4, district_id = $5,
                 latitude = $6, longitude = $7, is_active = $8, verified_at = $9
             WHERE id = $1
             RETURNING *`,
            [
              id,
              data.name_ar,
              data.name_en,
              data.governorate_id,
              data.district_id,
              data.latitude,
              data.longitude,
              data.is_active,
              data.verified_at
            ]
          )
        ).rows[0] || null
      );
    },
    async remove(id: number) {
      await q('UPDATE posts SET hospital_id = NULL WHERE hospital_id = $1', [
        id
      ]);
      return (await q('DELETE FROM hospitals WHERE id = $1', [id])).rowCount;
    }
  };
}
export type HospitalsRepository = ReturnType<typeof createHospitalsRepository>;
