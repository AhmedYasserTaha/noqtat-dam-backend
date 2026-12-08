import { parsePage, toPaged, wantsPage, type PageInput } from '../../shared/pagination';
import { ValidationError } from '../../errors';
import { validate } from '../locations/service';
import type { HospitalsRepository } from './hospitals.repository';
import { dataCredit } from './hospitals.credit';
import type { HospitalRow } from './hospitals.types';
export function hospitalOut(h: HospitalRow) {
  return {
    id: h.id,
    name: h.name_ar,
    governorateId: h.governorate_id,
    districtId: h.district_id,
    latitude: h.latitude,
    longitude: h.longitude,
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
    byIds: repository.byIds,
    async find(id: number) {
      return (await repository.byIds([id]))[0] || null;
    }
  };
}
export type HospitalsService = ReturnType<typeof createHospitalsService>;
