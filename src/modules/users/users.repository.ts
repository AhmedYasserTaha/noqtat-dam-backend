import type { Query } from '../../db/types';
import type { UserRow } from './users.types';
export function createUsersRepository(q: Query) {
 return {
  async find(id:number,query=q){return (await query<UserRow>('SELECT * FROM users WHERE id = $1',[id])).rows[0]||null;},
  async byPhone(phone:string,query=q){return (await query<UserRow>('SELECT * FROM users WHERE phone = $1',[phone])).rows[0]||null;},
  async update(id:number,data:Partial<UserRow>,query=q){const keys=Object.keys(data) as (keyof UserRow)[];return (await query<UserRow>('UPDATE users SET '+keys.map((key,i)=>key+' = $'+(i+1)).join(', ')+' WHERE id = $'+(keys.length+1)+' RETURNING *',[...keys.map(key=>data[key]),id])).rows[0]!;},
  async claimToken(token:string,id:number,query=q){await query('UPDATE users SET fcm_token = NULL WHERE fcm_token = $1 AND id <> $2',[token,id]);},
  async password(id:number,hash:string,version:number|undefined,query=q){const params:unknown[]=[hash,id];if(version!==undefined)params.push(version);return (await query<{id:number}>('UPDATE users SET password_hash = $1, token_version = token_version + 1 WHERE id = $2'+(version!==undefined?' AND token_version = $3':'')+' RETURNING id',params)).rows.length>0;},
  async remove(id:number,query=q){await query('DELETE FROM users WHERE id = $1',[id]);},
  async tokens(ids:number[],query=q){if(!ids.length)return [];const users=(await query<UserRow>('SELECT * FROM users WHERE id IN ('+ids.map((_,i)=>'$'+(i+1)).join(',')+') AND notifications_enabled = true AND fcm_token IS NOT NULL',ids)).rows;return [...new Set(users.map(user=>user.fcm_token).filter((token):token is string=>!!token))];},
  async clearToken(token:string,query=q){await query('UPDATE users SET fcm_token = NULL WHERE fcm_token = $1',[token]);},
  async byIds(ids: number[], query = q) { if (!ids.length) return []; return (await query<UserRow>('SELECT * FROM users WHERE id IN ('+ids.map((_,i)=>'$'+(i+1)).join(',')+')', ids)).rows; },
  async recipients(governorateId: string, authorId: number, query = q) { return (await query<{id: number}>('SELECT id FROM users WHERE governorate_id = $1 AND is_available = true AND notifications_enabled = true AND id <> $2 ORDER BY id LIMIT 1000', [governorateId, authorId])).rows.map(row => row.id); },
 };
}
