import type { Query } from '../../db/types';
export function createReportsRepository(q: Query) {
  return {
    async existing(postId: number, userId: number) {
      return (
        (
          await q<{ id: number }>(
            'SELECT id FROM reports WHERE post_id = $1 AND reporter_id = $2',
            [postId, userId]
          )
        ).rows.length > 0
      );
    },
    async insert(
      postId: number,
      userId: number,
      reason: string,
      details: string | null
    ) {
      await q(
        'INSERT INTO reports (post_id,reporter_id,reason,details) VALUES ($1,$2,$3,$4)',
        [postId, userId, reason, details]
      );
    },
    async removeForUser(userId: number, query = q) {
      await query('DELETE FROM reports WHERE reporter_id = $1', [userId]);
    },
    async hiddenIds(userId: number) {
      return (
        await q<{ post_id: number }>(
          'SELECT post_id FROM reports WHERE reporter_id = $1',
          [userId]
        )
      ).rows.map((r) => r.post_id);
    },
    async removeForPost(id: number, query = q) {
      await query('DELETE FROM reports WHERE post_id = $1', [id]);
    }
  };
}
