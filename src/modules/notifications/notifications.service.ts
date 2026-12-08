import type { PushSender } from '../../services/push';
import type { UsersService } from '../users/users.service';
import type { NotificationsRepository } from './notifications.repository';
import type { NotificationMessage } from './notifications.types';
import type {
  NotificationsQuery,
  ReadNotifications
} from './notifications.schema';
import { iso } from '../../shared/validation';
import {
  pageMeta,
  pageOffset,
  parsePageNumber
} from '../../shared/pagination';
import type { Lang } from '../../i18n/messages';
import { renderNotification } from './notifications.i18n';
export function createNotificationsService(
  repository: NotificationsRepository,
  users: Pick<UsersService, 'tokens' | 'clearToken'>,
  push: PushSender | null
) {
  return {
    async notify(userIds: number[], message: NotificationMessage) {
      for (const id of userIds) await repository.insert(id, message);
      if (!push || !userIds.length) return;
      const tokens = await users.tokens(userIds);
      if (!tokens.length) return;
      const dead = await push.send(tokens, {
        title: message.title,
        body: message.body,
        data: { type: message.type, postId: message.postId ?? '' }
      });
      for (const token of dead || []) await users.clearToken(token);
    },
    async list(userId: number, input: NotificationsQuery, lang: Lang = 'ar') {
      const limit = Math.min(
        Math.max(parseInt(input.limit || '', 10) || 20, 1),
        50
      );
      const page = parsePageNumber(input.page);
      const offset = input.page === undefined ? undefined : pageOffset(page, limit);
      const [rows, unreadCount, total] = await Promise.all([
        repository.list(userId, limit, input.before, offset),
        repository.unread(userId),
        repository.count(userId)
      ]);
      return {
        items: rows.map((n) => ({
          id: n.id,
          type: n.type,
          postId: n.post_id,
          // الصفوف الجديدة بتتعرض بلغة الطلب، والقديمة (من غير params) بنصها المخزّن.
          ...(n.params
            ? renderNotification(n.params, lang)
            : { title: n.title, body: n.body }),
          read: n.read_at !== null,
          createdAt: iso(n.created_at)
        })),
        unreadCount,
        nextBefore: rows.length === limit ? rows.at(-1)!.id : null,
        pagination: pageMeta(total, page, limit)
      };
    },
    async markRead(userId: number, input: ReadNotifications) {
      await repository.read(userId, input.all ? null : input.ids);
      return { ok: true };
    },
    unread: repository.unread,
    cleanupUser: repository.removeForUser,
    removeForPost: repository.removeForPost
  };
}
export type NotificationsService = ReturnType<
  typeof createNotificationsService
>;
