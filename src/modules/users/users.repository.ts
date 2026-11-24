import type { Query } from '../../db/types';
import type { UserRow } from './users.types';
export function createUsersRepository(q: Query) {
 return {
  async byIds(ids: number[], query = q) { if (!ids.length) return []; return (await query<UserRow>('SELECT * FROM users WHERE id IN ('+ids.map((_,i)=>'$'+(i+1)).join(',')+')', ids)).rows; },
  async recipients(governorateId: string, authorId: number, query = q) { return (await query<{id: number}>('SELECT id FROM users WHERE governorate_id = $1 AND is_available = true AND notifications_enabled = true AND id <> $2 ORDER BY id LIMIT 1000', [governorateId, authorId])).rows.map(row => row.id); },
 };
}
