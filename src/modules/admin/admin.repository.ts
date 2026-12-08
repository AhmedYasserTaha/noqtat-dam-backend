// Administration owns no database tables. Read projections go through owner services.
import type { UsersService } from '../users/users.service';
import type { RequestsService } from '../requests/requests.service';
import type { PostsService } from '../posts/posts.service';
export function createAdminRepository(
  users: UsersService,
  requests: RequestsService,
  posts: PostsService
) {
  return {
    users: users.adminList,
    requests: requests.adminList,
    posts: posts.adminList,
    usersAdminCount: users.adminCount,
    requestsAdminCount: requests.adminCount,
    postsAdminCount: posts.adminCount,
    userCount: users.count,
    requestCount: requests.count,
    postCount: posts.count
  };
}
export type AdminRepository = ReturnType<typeof createAdminRepository>;
