import type { NotificationParams } from './notifications.i18n';
export interface NotificationRow {
  id: number;
  user_id: number;
  type: string;
  post_id: number | null;
  title: string;
  body: string;
  params: NotificationParams | null;
  read_at: Date | null;
  created_at: Date;
}
export interface NotificationMessage {
  type: string;
  postId?: number | null;
  title: string;
  body: string;
  params?: NotificationParams;
}
