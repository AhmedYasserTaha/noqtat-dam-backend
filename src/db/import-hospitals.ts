// بيستورد مستشفيات من ملف JSON متراجع. مفيش بيانات متضمنة في الكود.
// كل عنصر: { nameAr, nameEn?, governorateId, districtId?, latitude, longitude,
//            source, sourceRef?, verifiedAt? }
// verifiedAt لازم يتحط بس لو حد راجع المكان فعلًا. من غيره المستشفى بتتسجل "غير متراجعة".
import { validate } from '../modules/locations/service';
import type { Database } from './types';
export interface HospitalImport {
  nameAr: string;
  nameEn?: string | null;
  governorateId: string;
  districtId?: string | null;
  latitude: number;
  longitude: number;
  source: string;
  sourceRef?: string | null;
  verifiedAt?: string | null;
}
export function checkHospital(h: HospitalImport, index: number): string | null {
  const at = 'row ' + index + ': ';
  if (!h.nameAr || !h.nameAr.trim()) return at + 'nameAr is required';
  if (!h.source || !h.source.trim()) return at + 'source is required';
  if (
    typeof h.latitude !== 'number' ||
    typeof h.longitude !== 'number' ||
    h.latitude < 21 ||
    h.latitude > 32 ||
    h.longitude < 24 ||
    h.longitude > 37
  )
    return at + 'coordinates are outside Egypt';
  const location = validate(h.governorateId, h.districtId ?? null);
  if (location) return at + location;
  if (h.verifiedAt && Number.isNaN(Date.parse(h.verifiedAt)))
    return at + 'invalid verifiedAt';
  return null;
}
export async function importHospitals(
  pool: Database,
  rows: HospitalImport[],
  log: (message: string) => void = console.log
) {
  const errors = rows
    .map((row, i) => checkHospital(row, i + 1))
    .filter((e): e is string => e !== null);
  if (errors.length) throw new Error(errors.join('\n'));
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    for (const h of rows) {
      const params = [
        h.nameAr.trim(),
        h.nameEn ?? null,
        h.governorateId,
        h.districtId ?? null,
        h.latitude,
        h.longitude,
        h.source.trim(),
        h.sourceRef ?? null,
        h.verifiedAt ? new Date(h.verifiedAt) : null
      ];
      const existing = h.sourceRef
        ? (
            await client.query<{ id: number }>(
              'SELECT id FROM hospitals WHERE source = $1 AND source_ref = $2',
              [h.source.trim(), h.sourceRef]
            )
          ).rows[0]
        : undefined;
      if (existing) {
        await client.query(
          'UPDATE hospitals SET name_ar=$1, name_en=$2, governorate_id=$3, district_id=$4, latitude=$5, longitude=$6, verified_at=$7 WHERE id=$8',
          [...params.slice(0, 6), params[8], existing.id]
        );
      } else {
        await client.query(
          'INSERT INTO hospitals (name_ar,name_en,governorate_id,district_id,latitude,longitude,source,source_ref,verified_at) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)',
          params
        );
      }
    }
    await client.query('COMMIT');
    log('hospitals imported: ' + rows.length);
  } catch (error) {
    await client.query('ROLLBACK').catch(() => {});
    throw error;
  } finally {
    client.release();
  }
}
