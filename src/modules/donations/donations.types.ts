export interface DonationRow {
  id: number;
  title: string;
  description: string;
  hospital_name: string;
  governorate_id: string | null;
  image_url: string | null;
  report_image_url: string | null;
  goal_amount: number;
  collected_amount: number;
  donors_count: number;
  transfer_label: string | null;
  transfer_number: string | null;
  transfer_type: 'bank' | 'vodafone_cash' | 'instapay';
  show_in_ticker: boolean;
  status: 'active' | 'completed';
  completed_at: Date | null;
  created_at: Date;
  updated_at: Date;
}
export interface DonationReceiptRow {
  id: number;
  donation_id: number;
  user_id: number;
  image_url: string;
  created_at: Date;
}
export interface DonationUpdateRow {
  id: number;
  case_id: number;
  text: string;
  created_at: Date;
}
