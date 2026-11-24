export interface ResetRow {
  id: number;
  user_id: number;
  code_hash: string;
  expires_at: Date;
  attempts: number;
  used: boolean;
  created_at: Date;
}
