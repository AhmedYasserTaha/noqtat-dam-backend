export interface UserRow {
  id: number;
  name: string;
  phone: string;
  password_hash: string;
  token_version: number;
  blood_type: string;
  governorate_id: string | null;
  district_id: string | null;
  is_available: boolean;
  notifications_enabled: boolean;
  last_donation_at: Date | null;
  donations_count: number;
  fcm_token: string | null;
  avatar_url?: string | null;
  created_at: Date;
}
