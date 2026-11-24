export interface HospitalRow {
  id: number;
  name_ar: string;
  name_en: string | null;
  governorate_id: string;
  district_id: string | null;
  latitude: number;
  longitude: number;
  source: string;
  source_ref: string | null;
  verified_at: Date | null;
  is_active: boolean;
  created_at: Date;
}
