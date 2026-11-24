import type { Query } from '../../db/types';
export function createReportsRepository(q:Query){return {async hiddenIds(userId:number){return (await q<{post_id:number}>('SELECT post_id FROM reports WHERE reporter_id = $1',[userId])).rows.map(r=>r.post_id);},async removeForPost(id:number,query=q){await query('DELETE FROM reports WHERE post_id = $1',[id]);}};}
