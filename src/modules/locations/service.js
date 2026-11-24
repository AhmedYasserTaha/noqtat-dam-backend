// نسخة من بيانات المحافظات والمراكز اللي في التطبيق (assets/data/egypt)
// Source: Open Admin Data, CC-BY-4.0 (نفس ملف الفرونت).
const data = require('../../../egypt-locations.json');

const governorates = new Map(data.governorates.map((g) => [g.id, g]));
const districts = new Map(data.districts.map((d) => [d.id, d]));

function validate(governorateId, districtId) {
  if (governorateId == null && districtId == null) return null;
  if (governorateId == null) return 'governorateId is required with districtId';
  if (!governorates.has(governorateId)) return 'unknown governorateId';
  if (districtId != null) {
    const d = districts.get(districtId);
    if (!d || d.governorateId !== governorateId) return 'districtId does not belong to governorateId';
  }
  return null;
}

function describe(governorateId, districtId) {
  return {
    governorate: governorates.get(governorateId) || null,
    district: districts.get(districtId) || null,
  };
}

module.exports = { governorates: data.governorates, districts: data.districts, validate, describe };
