import type { PostRow } from '../../shared/serializers';
export type { PostRow };
export interface ReactionRow {
  post_id: number;
  user_id: number;
  value: number;
}
