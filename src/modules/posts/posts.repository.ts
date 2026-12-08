import type { Query } from '../../db/types';
import type { PostRow, ReactionRow } from './posts.types';
export function createPostsRepository(q: Query) {
  const select = "SELECT * FROM posts WHERE type = 'normal'";
  return {
    async reactionsFor(ids: number[]) {
      if (!ids.length) return [];
      return (
        await q<ReactionRow>(
          'SELECT * FROM post_reactions WHERE post_id IN (' +
            ids.map((_, i) => '$' + (i + 1)).join(',') +
            ')',
          ids
        )
      ).rows;
    },
    async count(status?: string, hidden: number[] = []) {
      const params: unknown[] = [];
      let where = '';
      if (hidden.length) {
        where +=
          ' AND id NOT IN (' +
          hidden
            .map((id) => {
              params.push(id);
              return '$' + params.length;
            })
            .join(',') +
          ')';
      }
      if (status === 'open') {
        params.push(new Date());
        where +=
          " AND status = 'open' AND (deadline IS NULL OR deadline > $" +
          params.length +
          ')';
      } else if (status) {
        params.push(status);
        where += ' AND status = $' + params.length;
      }
      return Number(
        (
          await q<{ n: string }>(
            "SELECT count(*) AS n FROM posts WHERE type = 'normal'" + where,
            params
          )
        ).rows[0]!.n
      );
    },
    async adminList(
      search: string,
      before: string | undefined,
      status: string,
      authors: number[],
      limit = 25,
      offset?: number
    ) {
      const params: unknown[] = [];
      let where = '';
      if (search) {
        params.push('%' + search + '%');
        let clause = 'text ILIKE $1';
        if (authors.length)
          clause +=
            ' OR author_id IN (' +
            authors
              .map((id) => {
                params.push(id);
                return '$' + params.length;
              })
              .join(',') +
            ')';
        where += ' AND (' + clause + ')';
      }
      if (status !== 'all') {
        if (status === 'open' || status === 'expired') {
          params.push(new Date());
          where +=
            status === 'open'
              ? " AND status = 'open' AND (deadline IS NULL OR deadline > $" +
                params.length +
                ')'
              : " AND status = 'open' AND deadline IS NOT NULL AND deadline <= $" +
                params.length;
        } else {
          params.push(status);
          where += ' AND status = $' + params.length;
        }
      }
      if (before) {
        params.push(before);
        where += ' AND id < $' + params.length;
      }
      const paging =
        ' LIMIT ' +
        (limit + 1) +
        (offset === undefined ? '' : ' OFFSET ' + offset);
      return (
        await q<PostRow>(
          "SELECT * FROM posts WHERE type = 'normal'" +
            where +
            ' ORDER BY id DESC' +
            paging,
          params
        )
      ).rows;
    },
    async adminCount(search: string, status: string, authors: number[]) {
      const params: unknown[] = [];
      let where = '';
      if (search) {
        params.push('%' + search + '%');
        let clause = 'text ILIKE $1';
        if (authors.length)
          clause +=
            ' OR author_id IN (' +
            authors
              .map((id) => {
                params.push(id);
                return '$' + params.length;
              })
              .join(',') +
            ')';
        where += ' AND (' + clause + ')';
      }
      if (status !== 'all') {
        if (status === 'open' || status === 'expired') {
          params.push(new Date());
          where +=
            status === 'open'
              ? " AND status = 'open' AND (deadline IS NULL OR deadline > $" +
                params.length +
                ')'
              : " AND status = 'open' AND deadline IS NOT NULL AND deadline <= $" +
                params.length;
        } else {
          params.push(status);
          where += ' AND status = $' + params.length;
        }
      }
      return Number(
        (
          await q<{ n: string }>(
            "SELECT count(*) AS n FROM posts WHERE type = 'normal'" + where,
            params
          )
        ).rows[0]!.n
      );
    },
    async owned(userId: number, query = q) {
      return (await query<PostRow>(select + ' AND author_id = $1', [userId]))
        .rows;
    },
    async removeUserReactions(userId: number, query = q) {
      await query('DELETE FROM post_reactions WHERE user_id = $1', [userId]);
    },
    async find(id: string | number, query = q) {
      if (!/^\d+$/.test(String(id))) return null;
      return (
        (await query<PostRow>(select + ' AND id = $1', [id])).rows[0] || null
      );
    },
    async create(userId: number, text: string, query = q) {
      return (
        await query<{ id: number }>(
          "INSERT INTO posts (author_id,type,text) VALUES ($1,'normal',$2) RETURNING id",
          [userId, text]
        )
      ).rows[0]!.id;
    },
    async list(
      hidden: number[],
      limit: number,
      before?: string,
      offset?: number,
      query = q
    ) {
      const params: unknown[] = [];
      let where = '';
      if (hidden.length) {
        where +=
          ' AND id NOT IN (' +
          hidden
            .map((id) => {
              params.push(id);
              return '$' + params.length;
            })
            .join(',') +
          ')';
      }
      if (before) {
        params.push(Number(before));
        where += ' AND id < $' + params.length;
      }
      const paging =
        ' LIMIT ' + limit + (offset === undefined ? '' : ' OFFSET ' + offset);
      return (
        await query<PostRow>(
          select + where + ' ORDER BY id DESC' + paging,
          params
        )
      ).rows;
    },
    async reactions(postId: number, query = q) {
      return (
        await query<ReactionRow>(
          'SELECT * FROM post_reactions WHERE post_id = $1',
          [postId]
        )
      ).rows;
    },
    async reaction(
      postId: number,
      userId: number,
      value: number | null,
      exists: boolean,
      query = q
    ) {
      if (value === null)
        await query(
          'DELETE FROM post_reactions WHERE post_id = $1 AND user_id = $2',
          [postId, userId]
        );
      else if (exists)
        await query(
          'UPDATE post_reactions SET value = $1, updated_at = now() WHERE post_id = $2 AND user_id = $3',
          [value, postId, userId]
        );
      else
        await query(
          'INSERT INTO post_reactions (post_id,user_id,value) VALUES ($1,$2,$3)',
          [postId, userId, value]
        );
    },
    async update(id: number, authorId: number, text: string, query = q) {
      return (
        await query<{ id: number }>(
          "UPDATE posts SET text = $1 WHERE id = $2 AND author_id = $3 AND type = 'normal' RETURNING id",
          [text, id, authorId]
        )
      ).rows.length > 0;
    },
    async remove(id: number, query = q) {
      await query('DELETE FROM post_reactions WHERE post_id = $1', [id]);
      await query("DELETE FROM posts WHERE id = $1 AND type = 'normal'", [id]);
    }
  };
}
export type PostsRepository = ReturnType<typeof createPostsRepository>;
