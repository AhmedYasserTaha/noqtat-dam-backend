import type { Query, Transaction } from '../../db/types';
import { ForbiddenError, NotFoundError } from '../../errors';
import { postOut } from '../../shared/serializers';
import {
  pageMeta,
  pageOffset,
  parsePageNumber
} from '../../shared/pagination';
import type { UserRow } from '../users/users.types';
import type { UsersService } from '../users/users.service';
import type { PostRow } from './posts.types';
import type { PostBody, Reaction, PostsQuery } from './posts.schema';
import type { PostsRepository } from './posts.repository';
export interface PostDependencies {
  repository: PostsRepository;
  users: Pick<UsersService, 'byIds' | 'notificationRecipients' | 'matchingIds'>;
  transaction: Transaction;
  hiddenIds(userId: number): Promise<number[]>;
  removeReports(id: number, query: Query): Promise<void>;
}
export function createPostsService({
  repository: r,
  users,
  transaction,
  hiddenIds,
  removeReports
}: PostDependencies) {
  async function requirePost(id: string | number) {
    const row = await r.find(id);
    if (!row) throw new NotFoundError('post not found');
    return row;
  }
  async function decorate(rows: PostRow[], viewerId: number) {
    const [authors, allReactions] = await Promise.all([
      users.byIds([...new Set(rows.map((row) => row.author_id))]),
      r.reactionsFor(rows.map((row) => row.id))
    ]);
    return Promise.all(
      rows.map(async (row) => {
        const reactions = allReactions.filter(
          (reaction) => reaction.post_id === row.id
        );
        const counts = {
          [row.id]: {
            like: reactions.filter((v) => v.value === 1).length,
            dislike: reactions.filter((v) => v.value === -1).length
          }
        };
        const mine: Record<number, string> = {};
        const reaction = reactions.find((v) => v.user_id === viewerId);
        if (reaction) mine[row.id] = reaction.value === 1 ? 'like' : 'dislike';
        return postOut(
          {
            ...row,
            author_name: authors.find((a) => a.id === row.author_id)?.name || ''
          },
          { viewerId, counts, mine }
        );
      })
    );
  }
  async function get(id: string | number, user: UserRow) {
    return (await decorate([await requirePost(id)], user.id))[0]!;
  }
  return {
    find: r.find,
    decorate,
    get,
    count: r.count,
    async adminList(
      search: string,
      before: string | undefined,
      status = 'all',
      limit = 25,
      offset?: number
    ) {
      const authors = search ? await users.matchingIds(search) : [];
      const rows = await r.adminList(search, before, 'all', authors, limit, offset);
      const accounts = await users.byIds([
        ...new Set(rows.map((row) => row.author_id))
      ]);
      return rows.map((row) => ({
        ...row,
        author_name:
          accounts.find((account) => account.id === row.author_id)?.name || ''
      }));
    },
    async adminCount(search: string, _status = 'all') {
      const authors = search ? await users.matchingIds(search) : [];
      return r.adminCount(search, 'all', authors);
    },
    async cleanupUser(userId: number, query: Query) {
      await r.removeUserReactions(userId, query);
      for (const row of await r.owned(userId, query)) {
        await removeReports(row.id, query);
        await r.remove(row.id, query);
      }
    },
    async create(body: PostBody, user: UserRow) {
      const id = await transaction((query) =>
        r.create(user.id, body.text.trim(), query)
      );
      return get(id, user);
    },
    async list(input: PostsQuery, user: UserRow) {
      const limit = Math.min(
        Math.max(parseInt(input.limit || '', 10) || 20, 1),
        50
      );
      const page = parsePageNumber(input.page);
      const offset = input.page === undefined ? undefined : pageOffset(page, limit);
      const hidden = await hiddenIds(user.id);
      const [rows, total] = await Promise.all([
        r.list(hidden, limit, input.before, offset),
        r.count(undefined, hidden)
      ]);
      return {
        items: await decorate(rows, user.id),
        nextBefore: rows.length === limit ? rows.at(-1)!.id : null,
        pagination: pageMeta(total, page, limit)
      };
    },
    async update(id: string, body: PostBody, user: UserRow) {
      const row = await requirePost(id);
      if (row.author_id !== user.id) throw new ForbiddenError('not your post');
      const updated = await transaction((query) =>
        r.update(row.id, user.id, body.text.trim(), query)
      );
      if (!updated) throw new NotFoundError('post not found');
      return get(row.id, user);
    },
    async remove(id: string, user: UserRow) {
      const row = await requirePost(id);
      if (row.author_id !== user.id) throw new ForbiddenError('not your post');
      await transaction(async (query) => {
        await removeReports(row.id, query);
        await r.remove(row.id, query);
      });
      return { ok: true };
    },
    async react(id: string, reaction: Reaction, user: UserRow) {
      const row = await requirePost(id);
      await transaction(async (query) => {
        const existing = (await r.reactions(row.id, query)).some(
          (v) => v.user_id === user.id
        );
        await r.reaction(
          row.id,
          user.id,
          reaction === null ? null : reaction === 'like' ? 1 : -1,
          existing,
          query
        );
      });
      return get(row.id, user);
    }
  };
}
export type PostsService = ReturnType<typeof createPostsService>;
