import type { Query } from '../../db/types';
import type { ResetRow } from './auth.types';
export function createAuthRepository(q: Query) {
  return {
    async invalidateResets(id: number, query = q) {
      await query('UPDATE password_resets SET used = true WHERE user_id = $1', [
        id
      ]);
    },
    async cleanupUser(id: number, query = q) {
      await query('DELETE FROM password_resets WHERE user_id = $1', [id]);
    },
    async recent(userId: number) {
      return Number(
        (
          await q<{ n: string }>(
            'SELECT count(*) AS n FROM password_resets WHERE user_id = $1 AND created_at > $2',
            [userId, new Date(Date.now() - 60 * 60 * 1000)]
          )
        ).rows[0]!.n
      );
    },
    async create(userId: number, hash: string, expires: Date, query = q) {
      await query(
        'INSERT INTO password_resets (user_id,code_hash,expires_at) VALUES ($1,$2,$3)',
        [userId, hash, expires]
      );
    },
    async latest(userId: number) {
      return (
        (
          await q<ResetRow>(
            'SELECT * FROM password_resets WHERE user_id = $1 AND used = false ORDER BY id DESC LIMIT 1',
            [userId]
          )
        ).rows[0] || null
      );
    },
    async failed(id: number) {
      await q(
        'UPDATE password_resets SET attempts = attempts + 1 WHERE id = $1',
        [id]
      );
    },
    async claim(id: number, query = q) {
      return (
        (
          await query<{ id: number }>(
            'UPDATE password_resets SET used = true WHERE id = $1 AND used = false AND attempts < 5 AND expires_at > $2 RETURNING id',
            [id, new Date()]
          )
        ).rows.length > 0
      );
    }
  };
}
export type AuthRepository = ReturnType<typeof createAuthRepository>;
