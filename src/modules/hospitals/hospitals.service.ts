import { z } from 'zod';
import { parsePage, toPaged, wantsPage, type PageInput } from '../../shared/pagination';
import { NotFoundError, ValidationError } from '../../errors';
import { validate } from '../locations/service';
import type { HospitalsRepository } from './hospitals.repository';
import { dataCredit } from './hospitals.credit';
import type { HospitalRow } from './hospitals.types';

export const hospitalBodySchema = z.object({
  nameAr: z.string({ error: 'invalid hospitalName' }).trim().min(1, 'invalid hospitalName').max(200, 'invalid hospitalName'),
  nameEn: z.string().trim().max(200).nullable().optional(),
  governorateId: z.string({ error: 'governorateId is required' }).trim().min(1, 'governorateId is required'),
  districtId: z.string().trim().min(1).nullable().optional(),
  latitude: z.coerce.number().min(-90).max(90),
  longitude: z.coerce.number().min(-180).max(180),
  isActive: z.boolean().optional().default(true),
  verified: z.boolean().optional().default(true)
});

export type HospitalBody = z.infer<typeof hospitalBodySchema>;

export function hospitalOut(h: HospitalRow) {
  return {
    id: h.id,
    name: h.name_ar,
    nameAr: h.name_ar,
    nameEn: h.name_en,
    governorateId: h.governorate_id,
    districtId: h.district_id,
    latitude: h.latitude,
    longitude: h.longitude,
    isActive: h.is_active,
    // true بس لو حد راجع الموقع فعلًا (verified_at متسجل)
    isVerified: h.verified_at !== null,
    dataCredit: dataCredit(h.source)
  };
}
export function createHospitalsService(repository: HospitalsRepository) {
  return {
    async list(governorateId: string, districtId?: string, input: PageInput = {}) {
      const error = validate(governorateId, districtId ?? null);
      if (error) throw new ValidationError(error);
      const page = wantsPage(input) ? parsePage(input) : undefined;
      if (!page) return (await repository.list(governorateId, districtId)).map(hospitalOut);
      const [rows, total] = await Promise.all([
        repository.list(governorateId, districtId, page),
        repository.count(governorateId, districtId)
      ]);
      const paged = toPaged(rows, page, total);
      return { ...paged, items: paged.items.map(hospitalOut) };
    },
    async adminList(governorateId?: string, districtId?: string) {
      return (await repository.adminList(governorateId, districtId)).map(hospitalOut);
    },
    async create(body: HospitalBody) {
      const error = validate(body.governorateId, body.districtId ?? null);
      if (error) throw new ValidationError(error);
      const row = await repository.create({
        name_ar: body.nameAr,
        name_en: body.nameEn?.trim() || null,
        governorate_id: body.governorateId,
        district_id: body.districtId ?? null,
        latitude: body.latitude,
        longitude: body.longitude,
        is_active: body.isActive,
        verified_at: body.verified ? new Date() : null
      });
      return hospitalOut(row);
    },
    async update(id: number, body: HospitalBody) {
      const error = validate(body.governorateId, body.districtId ?? null);
      if (error) throw new ValidationError(error);
      const row = await repository.update(id, {
        name_ar: body.nameAr,
        name_en: body.nameEn?.trim() || null,
        governorate_id: body.governorateId,
        district_id: body.districtId ?? null,
        latitude: body.latitude,
        longitude: body.longitude,
        is_active: body.isActive,
        verified_at: body.verified ? new Date() : null
      });
      if (!row) throw new NotFoundError('unknown hospitalId');
      return hospitalOut(row);
    },
    async remove(id: number) {
      const deleted = await repository.remove(id);
      if (!deleted) throw new NotFoundError('unknown hospitalId');
      return { ok: true };
    },
    byIds: repository.byIds,
    async find(id: number) {
      return (await repository.byIds([id]))[0] || null;
    }
  };
}
export type HospitalsService = ReturnType<typeof createHospitalsService>;
