import { ForbiddenError, UnauthorizedError } from '../../errors';
import { signToken, verifyPassword } from '../auth/security';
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
      const user = await users.byPhone(body.phone);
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
      const rows =
        kind === 'users'
          ? await repository.users(input.search, input.before)
          : await repository[kind](input.search, input.before, input.status);
      const items = rows.slice(0, 25).map((row: LocatedRow) => {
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
      return { items, nextBefore: rows.length > 25 ? items[24]!.id : null };
    }
  };
}
export type AdminService = ReturnType<typeof createAdminService>;
