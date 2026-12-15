import { NotFoundError } from '../../errors';
import { iso } from '../../shared/validation';
import type { UploadService } from '../uploads/uploads.service';
import type { NotificationsService } from '../notifications/notifications.service';
import type { ContactRepository } from './contact.repository';
import type { ContactCreate, ContactReply } from './contact.schema';
import type { ContactMessageRow } from './contact.types';

export interface ContactDeps {
  repository: ContactRepository;
  upload: UploadService;
  notifications: NotificationsService;
}

const view = (row: ContactMessageRow) => ({
  id: row.id,
  userId: row.user_id,
  name: row.name,
  email: row.email,
  phone: row.phone,
  message: row.message,
  imageUrl: row.image_url,
  status: row.status,
  isRead: Boolean(row.is_read),
  adminReply: row.admin_reply,
  repliedAt: iso(row.replied_at),
  createdAt: iso(row.created_at)
});

export function createContactService({ repository, upload, notifications }: ContactDeps) {
  return {
    async create(userId: number, input: ContactCreate) {
      let imageUrl: string | null = null;
      if (input.imageDataUrl) {
        imageUrl = (await upload.save(input.imageDataUrl)).url;
      }
      const row = await repository.create(userId, { ...input, imageUrl });
      return view(row);
    },
    async mine(userId: number) {
      return { items: (await repository.mine(userId)).map(view) };
    },
    async adminList(status: 'all' | 'open' | 'replied' | 'closed', search: string) {
      const [rows, unread] = await Promise.all([
        repository.list(status, search),
        repository.unreadCount()
      ]);
      return { items: rows.map(view), unreadCount: unread };
    },
    async unreadCount() {
      const [unread, latest] = await Promise.all([
        repository.unreadCount(),
        repository.latestUnread()
      ]);
      return {
        unread,
        latest: latest ? { id: latest.id, name: latest.name, message: latest.message } : null
      };
    },
    async markRead(id: number) {
      const row = await repository.markRead(id);
      if (!row) throw new NotFoundError('contact message not found');
      return view(row);
    },
    async reply(id: number, input: ContactReply) {
      const existing = await repository.find(id);
      if (!existing) throw new NotFoundError('contact message not found');
      const row = (await repository.reply(id, input))!;
      if (row.user_id) {
        const preview = row.admin_reply ? row.admin_reply.slice(0, 180) : undefined;
        await notifications.notify([row.user_id], {
          type: 'contact_reply',
          postId: null,
          params: { key: 'contact_reply', replyPreview: preview },
          title: 'رد على رسالتك',
          body: preview || 'تم الرد على رسالة اتصل بنا الخاصة بك.'
        });
      }
      return view(row);
    }
  };
}
export type ContactService = ReturnType<typeof createContactService>;
