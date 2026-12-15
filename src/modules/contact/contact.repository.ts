import type { Query } from '../../db/types';
import type { ContactCreate, ContactReply } from './contact.schema';
import type { ContactMessageRow } from './contact.types';

export function createContactRepository(q: Query) {
  return {
    async create(userId: number, input: ContactCreate & { imageUrl: string | null }) {
      return (
        await q<ContactMessageRow>(
          'INSERT INTO contact_messages (user_id,name,email,phone,message,image_url) VALUES ($1,$2,$3,$4,$5,$6) RETURNING *',
          [userId, input.name, input.email, input.phone, input.message, input.imageUrl]
        )
      ).rows[0]!;
    },
    async mine(userId: number) {
      return (
        await q<ContactMessageRow>(
          'SELECT * FROM contact_messages WHERE user_id = $1 ORDER BY id DESC LIMIT 100',
          [userId]
        )
      ).rows;
    },
    async list(status: 'all' | 'open' | 'replied' | 'closed', search: string) {
      const params: unknown[] = [];
      const conditions: string[] = [];
      if (status !== 'all') {
        params.push(status);
        conditions.push('status = $' + params.length);
      }
      if (search) {
        params.push('%' + search + '%');
        const p = '$' + params.length;
        conditions.push('(name ILIKE ' + p + ' OR email ILIKE ' + p + ' OR phone ILIKE ' + p + ' OR message ILIKE ' + p + ')');
      }
      const where = conditions.length ? ' WHERE ' + conditions.join(' AND ') : '';
      return (
        await q<ContactMessageRow>(
          'SELECT * FROM contact_messages' + where + ' ORDER BY id DESC LIMIT 200',
          params
        )
      ).rows;
    },
    async find(id: number) {
      return (await q<ContactMessageRow>('SELECT * FROM contact_messages WHERE id = $1', [id])).rows[0];
    },
    async reply(id: number, input: ContactReply) {
      return (
        await q<ContactMessageRow>(
          "UPDATE contact_messages SET admin_reply=$2, status=$3, is_read=true, replied_at=now() WHERE id=$1 RETURNING *",
          [id, input.reply, input.status]
        )
      ).rows[0];
    },
    async markRead(id: number) {
      return (
        await q<ContactMessageRow>(
          'UPDATE contact_messages SET is_read = true WHERE id = $1 RETURNING *',
          [id]
        )
      ).rows[0];
    },
    async unreadCount() {
      const res = await q<{ n: string }>(
        'SELECT count(*) AS n FROM contact_messages WHERE is_read = false'
      );
      return Number(res.rows[0]?.n ?? 0);
    },
    async latestUnread() {
      const res = await q<{ id: number; name: string; message: string }>(
        'SELECT id, name, message FROM contact_messages WHERE is_read = false ORDER BY id DESC LIMIT 1'
      );
      return res.rows[0] ?? null;
    }
  };
}
export type ContactRepository = ReturnType<typeof createContactRepository>;
