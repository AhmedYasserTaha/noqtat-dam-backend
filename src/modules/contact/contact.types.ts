export interface ContactMessageRow {
  id: number;
  user_id: number | null;
  name: string;
  email: string | null;
  phone: string | null;
  message: string;
  image_url: string | null;
  status: 'open' | 'replied' | 'closed';
  is_read?: boolean;
  admin_reply: string | null;
  replied_at: Date | null;
  created_at: Date;
}
