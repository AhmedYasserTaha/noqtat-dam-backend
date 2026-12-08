import type { Query } from '../../db/types';
import type {
  NotificationRow,
  NotificationMessage
} from './notifications.types';
export function createNotificationsRepository(q: Query) {
  return {
    async removeForUser(userId: number, query = q) {
      await query('DELETE FROM notifications WHERE user_id = $1', [userId]);
    },
    async insert(userId: number, message: NotificationMessage, query = q) {
      await query(
        'INSERT INTO notifications (user_id,type,post_id,title,body,params) VALUES ($1,$2,$3,$4,$5,$6)',
        [
          userId,
          message.type,
          message.postId ?? null,
          message.title,
          message.body,
          message.params ? JSON.stringify(message.params) : null
        ]
      );
    },
    async list(
      userId: number,
      limit: number,
      before?: string,
      offset?: number,
      query = q
    ) {
      const params: unknown[] = [userId];
      let where = '';
      if (before) {
        params.push(Number(before));
        where = ' AND id < $2';
      }
      const paging =
        ' LIMIT ' + limit + (offset === undefined ? '' : ' OFFSET ' + offset);
      return (
        await query<NotificationRow>(
          'SELECT * FROM notifications WHERE user_id = $1' +
            where +
            ' ORDER BY id DESC' +
            paging,
          params
        )
      ).rows;
    },
    async count(userId: number, query = q) {
      return Number(
        (
          await query<{ n: string }>(
            'SELECT count(*) AS n FROM notifications WHERE user_id = $1',
            [userId]
          )
        ).rows[0]!.n
      );
    },
    async unread(userId: number, query = q) {
      return Number(
        (
          await query<{ n: string }>(
            'SELECT count(*) AS n FROM notifications WHERE user_id = $1 AND read_at IS NULL',
            [userId]
          )
        ).rows[0]!.n
      );
    },
    async read(userId: number, ids: number[] | null, query = q) {
      const params: unknown[] = [userId];
      const where = ids
        ? ' AND id IN (' +
          ids
            .map((id) => {
              params.push(id);
              return '$' + params.length;
            })
            .join(',') +
          ')'
        : '';
      await query(
        'UPDATE notifications SET read_at = now() WHERE user_id = $1 AND read_at IS NULL' +
          where,
        params
      );
    },
    async removeForPost(id: number, query = q) {
      await query('DELETE FROM notifications WHERE post_id = $1', [id]);
    }
  };
}
export type NotificationsRepository = ReturnType<
  typeof createNotificationsRepository
>;
