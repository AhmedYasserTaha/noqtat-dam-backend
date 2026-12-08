import { ForbiddenError, UnauthorizedError } from '../../errors';
import {
  pageMeta,
  pageOffset,
  parsePageNumber
} from '../../shared/pagination';
import {
  normalizePhone,
  signAdminToken,
  signToken,
  verifyPassword
} from '../auth/security';
import locations = require('../locations/service');
import type { UsersService } from '../users/users.service';
import type { UserRow } from '../users/users.types';
import type { AdminRepository } from './admin.repository';
import type { AdminQuery, AdminLogin } from './admin.schema';
import type { AdminSection, LocatedRow } from './admin.types';
export function createAdminService(
  repository: AdminRepository,
  users: Pick<UsersService, 'byPhone'>
) {
  const allowed = (user: UserRow) =>
    (process.env.ADMIN_USER_IDS || '')
      .split(',')
      .map((id) => id.trim())
      .includes(String(user.id));
  return {
    authorize(user: UserRow) {
      if (!allowed(user)) throw new ForbiddenError('admin access required');
    },
    async login(body: AdminLogin) {
      const adminUser = (process.env.ADMIN_USERNAME || 'admin').trim();
      const adminPass = process.env.ADMIN_PASSWORD || '123456';
      if (body.identifier === adminUser && body.password === adminPass) {
        return { token: signAdminToken(adminUser), name: adminUser };
      }
      const phone = normalizePhone(body.identifier);
      if (!phone) throw new UnauthorizedError('invalid credentials');
      const user = await users.byPhone(phone);
      if (
        !user ||
        !allowed(user) ||
        !verifyPassword(body.password, user.password_hash)
      )
        throw new UnauthorizedError('invalid credentials');
      return { token: signToken(user.id, user.token_version), name: user.name };
    },
    async stats() {
      return {
        users: await repository.userCount(),
        open: await repository.requestCount('open'),
        fulfilled: await repository.requestCount('fulfilled'),
        posts: await repository.postCount()
      };
    },
    async list(kind: AdminSection, input: AdminQuery) {
      const limit = Math.min(Math.max(Number(input.limit) || 25, 1), 100);
      const page = parsePageNumber(input.page);
      const offset = input.page === undefined ? undefined : pageOffset(page, limit);
      const [rows, total] = await Promise.all([
        kind === 'users'
          ? repository.users(input.search, input.before, limit, offset)
          : kind === 'requests'
            ? repository.requests(
                input.search,
                input.before,
                input.status,
                limit,
                offset,
                input.governorateId
              )
            : repository.posts(input.search, input.before, input.status, limit, offset),
        kind === 'users'
          ? repository.usersAdminCount(input.search)
          : kind === 'requests'
            ? repository.requestsAdminCount(
                input.search,
                input.status,
                input.governorateId
              )
            : repository.postsAdminCount(input.search, input.status)
      ]);
      const items = rows.slice(0, limit).map((row: LocatedRow) => {
        const { governorate, district } = locations.describe(
          row.governorate_id,
          row.district_id
        );
        return {
          ...row,
          governorate_name: governorate?.ar || null,
          district_name: district?.ar || null
        };
      });
      return {
        items,
        nextBefore: rows.length > limit ? items[limit - 1]!.id : null,
        pagination: pageMeta(total, page, limit)
      };
    }
  };
}
export type AdminService = ReturnType<typeof createAdminService>;
