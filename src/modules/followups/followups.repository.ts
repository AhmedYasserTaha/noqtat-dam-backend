import type { Query } from '../../db/types';

export interface FollowupState {
  post_id: number;
  reminder_count: number;
  last_reminded_at: Date;
}

// بيملك جدول request_followups بس. الطلبات والتعهدات بتجيبها خدمة الطلبات.
export function createFollowupsRepository(q: Query) {
  return {
    async states(query = q) {
      return (
        await query<FollowupState>(
          'SELECT post_id, reminder_count, last_reminded_at FROM request_followups'
        )
      ).rows;
    },
    async mark(postId: number, now: Date, query = q) {
      const updated = await query<{ post_id: number }>(
        'UPDATE request_followups SET reminder_count = reminder_count + 1, last_reminded_at = $2 WHERE post_id = $1 RETURNING post_id',
        [postId, now]
      );
      if (!updated.rows.length)
        await query(
          'INSERT INTO request_followups (post_id, reminder_count, last_reminded_at) VALUES ($1, 1, $2)',
          [postId, now]
        );
    }
  };
}
export type FollowupsRepository = ReturnType<typeof createFollowupsRepository>;
