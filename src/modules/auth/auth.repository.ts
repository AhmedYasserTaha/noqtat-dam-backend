import type {Query} from '../../db/types';
export function createAuthRepository(q:Query){return {async invalidateResets(id:number,query=q){await query('UPDATE password_resets SET used = true WHERE user_id = $1',[id]);},async cleanupUser(id:number,query=q){await query('DELETE FROM password_resets WHERE user_id = $1',[id]);}};}
