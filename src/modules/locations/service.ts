// نسخة من بيانات المحافظات والمراكز اللي في التطبيق (assets/data/egypt)
// Source: Open Admin Data, CC-BY-4.0 (نفس ملف الفرونت).
import data from '../../../egypt-locations.json';

const governorateMap = new Map(data.governorates.map((g) => [g.id, g]));
const districtMap = new Map(data.districts.map((d) => [d.id, d]));

function validate(
  governorateId: string | null | undefined,
  districtId: string | null | undefined
) {
  if (governorateId == null && districtId == null) return null;
  if (governorateId == null) return 'governorateId is required with districtId';
  if (!governorateMap.has(governorateId || '')) return 'unknown governorateId';
  if (districtId != null) {
    const d = districtMap.get(districtId || '');
    if (!d || d.governorateId !== governorateId)
      return 'districtId does not belong to governorateId';
  }
  return null;
}

function describe(
  governorateId: string | null | undefined,
  districtId: string | null | undefined
) {
  return {
    governorate: governorateMap.get(governorateId || '') || null,
    district: districtMap.get(districtId || '') || null
  };
}

export const governorates = data.governorates;
export const districts = data.districts;
export { validate, describe };
