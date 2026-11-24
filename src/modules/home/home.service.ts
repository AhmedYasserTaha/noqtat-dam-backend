import type { RequestsService } from '../requests/requests.service';
import type { PostsService } from '../posts/posts.service';
import type { NotificationsService } from '../notifications/notifications.service';
import type { UserRow } from '../users/users.types';
import { publicUser } from '../../shared/serializers';
export function createHomeService(
  requests: RequestsService,
  posts: PostsService,
  notifications: NotificationsService
) {
  return {
    async get(user: UserRow) {
      const me = publicUser(user);
      return {
        readiness: {
          isAvailable: me.isAvailable,
          lastDonationAt: me.lastDonationAt,
          donationsCount: me.donationsCount,
          selfReported: true
        },
        ...(await requests.home(user)),
        posts: (await posts.list({ limit: '10' }, user)).items,
        unreadNotifications: await notifications.unread(user.id)
      };
    }
  };
}
