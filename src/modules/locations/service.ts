// نسخة ابتدائية من بيانات المحافظات والمراكز (تُستورد تلقائيًا لقاعدة البيانات وتُدار من الداش بورد).
import data from '../../../egypt-locations.json';

export interface Governorate {
  id: string;
  ar: string;
  en: string;
}

export interface District {
  id: string;
  governorateId: string;
  ar: string;
  en: string;
}

export const seedGovernorates: Governorate[] = data.governorates;
export const seedDistricts: District[] = data.districts;

export let governorates: Governorate[] = [...seedGovernorates];
export let districts: District[] = [...seedDistricts];

let governorateMap = new Map(governorates.map((g) => [g.id, g]));
let districtMap = new Map(districts.map((d) => [d.id, d]));

export function syncLocations(govs: Governorate[], dists: District[]) {
  governorates = govs;
  districts = dists;
  governorateMap = new Map(govs.map((g) => [g.id, g]));
  districtMap = new Map(dists.map((d) => [d.id, d]));
}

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

export { validate, describe };
