export interface RequestRow {
  id: number;
  author_id: number;
  author_name: string;
  type: string;
  blood_type: string;
  bags_needed: number;
  bags_collected: number;
  hospital_name: string;
  hospital_id: number | null;
  governorate_id: string;
  district_id: string | null;
  district_ids?: string[] | null;
  urgency: string;
  deadline: Date | null;
  contact_phone: string;
  notes: string | null;
  status: string;
  is_verified: boolean;
  created_at: Date;
  updated_at?: Date | null;
}
export interface PledgeRow {
  post_id: number;
  donor_id: number;
  status: string;
  show_in_ticker: boolean;
  created_at: Date;
  updated_at: Date;
}
export type RequestWrite = Partial<
  Omit<RequestRow, 'id' | 'author_name' | 'created_at' | 'updated_at'>
>;
