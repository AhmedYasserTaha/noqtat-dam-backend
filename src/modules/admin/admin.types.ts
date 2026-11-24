export type AdminSection = 'users' | 'requests' | 'posts';
export interface LocatedRow {
  id: number;
  governorate_id?: string | null;
  district_id?: string | null;
}
