import type { PageInput } from '../../shared/pagination';
import type { createUsersRepository } from './users.repository';
import type { Query, Transaction } from '../../db/types';
import {
  ConflictError,
  UnauthorizedError,
  ValidationError
} from '../../errors';
import { publicUser } from '../../shared/serializers';
import { hashPassword, verifyPassword } from '../auth/security';
import locations = require('../locations/service');
import type { UserRow } from './users.types';
import type { UploadService } from '../uploads/uploads.service';
import type {
  ProfileInput,
  ChangePasswordInput,
  FcmTokenInput
} from './users.schema';
export interface UserLifecycle {
  transaction: Transaction;
  upload?: UploadService;
  invalidateResets(id: number, query: Query): Promise<void>;
  cleanup(id: number, query: Query): Promise<void>;
  donations(id: number, input?: PageInput): Promise<unknown>;
}
export function createUsersService(
  repository: ReturnType<typeof createUsersRepository>,
  lifecycle: UserLifecycle
) {
  return {
    tokens: repository.tokens,
    clearToken: repository.clearToken,
    byIds: repository.byIds,
    notificationRecipients: repository.recipients,
    notifiableIds: () => repository.notifiable(1000),
    find: repository.find,
    byPhone: repository.byPhone,
    password: repository.password,
    me: publicUser,
    createAccount: repository.create,
    count: repository.count,
    matchingIds: repository.matchingIds,
    adminList: repository.adminList,
    adminCount: repository.adminCount,
    async update(body: ProfileInput, user: UserRow) {
      const data: Partial<UserRow> = {};
      if (body.name !== undefined) data.name = body.name;
      if (body.phone !== undefined) data.phone = body.phone;
      if (body.bloodType !== undefined) data.blood_type = body.bloodType;
      if (body.governorateId !== undefined || body.districtId !== undefined) {
        const g =
          body.governorateId !== undefined
            ? body.governorateId
            : user.governorate_id;
        const d =
          body.districtId !== undefined
            ? body.districtId
            : body.governorateId !== undefined
              ? null
              : user.district_id;
        const error = locations.validate(g, d);
        if (error) throw new ValidationError(error);
        data.governorate_id = g;
        data.district_id = d;
      }
      if (body.isAvailable !== undefined) data.is_available = body.isAvailable;
      if (body.notificationsEnabled !== undefined)
        data.notifications_enabled = body.notificationsEnabled;
      if (body.lastDonationAt !== undefined)
        data.last_donation_at =
          body.lastDonationAt === null ? null : new Date(body.lastDonationAt);
      if (body.donationsCount !== undefined)
        data.donations_count = body.donationsCount;
      if (!Object.keys(data).length)
        throw new ValidationError('nothing to update');
      try {
        return await lifecycle.transaction(async (query) => {
          return publicUser(await repository.update(user.id, data, query));
        });
      } catch (error) {
        if (
          error &&
          typeof error === 'object' &&
          'code' in error &&
          error.code === '23505'
        )
          throw new ConflictError('phone already registered');
        throw error;
      }
    },
    async updateFcmToken(body: FcmTokenInput, user: UserRow) {
      return lifecycle.transaction(async (query) => {
        if (body.fcmToken)
          await repository.claimToken(body.fcmToken, user.id, query);
        return publicUser(
          await repository.update(user.id, { fcm_token: body.fcmToken }, query)
        );
      });
    },
    async updateAvatar(dataUrl: string, user: UserRow) {
      if (!lifecycle.upload) throw new ValidationError('invalid image');
      const saved = await lifecycle.upload.save(dataUrl);
      const updated = await repository.update(user.id, { avatar_url: saved.url });
      return publicUser(updated);
    },
    async removeAvatar(user: UserRow) {
      const updated = await repository.update(user.id, { avatar_url: null });
      return publicUser(updated);
    },
    async changePassword(body: ChangePasswordInput, user: UserRow) {
      if (
        !verifyPassword(String(body.currentPassword ?? ''), user.password_hash)
      )
        throw new UnauthorizedError('wrong current password');
      const changed = await lifecycle.transaction(async (query) => {
        if (
          !(await repository.password(
            user.id,
            hashPassword(body.newPassword),
            user.token_version,
            query
          ))
        )
          return false;
        await lifecycle.invalidateResets(user.id, query);
        return true;
      });
      if (!changed) throw new UnauthorizedError('session expired');
      return { ok: true };
    },
    async donations(userId: number, input: PageInput = {}) {
      return lifecycle.donations(userId, input);
    },
    async remove(userId: number) {
      await lifecycle.transaction(async (query) => {
        await lifecycle.cleanup(userId, query);
        await repository.remove(userId, query);
      });
      return { ok: true };
    }
  };
}
export type UsersService = ReturnType<typeof createUsersService>;
