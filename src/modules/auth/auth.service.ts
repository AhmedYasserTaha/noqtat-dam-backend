import crypto from 'node:crypto';
import type { AuthRepository } from './auth.repository';
import type { UsersService } from '../users/users.service';
import type { Transaction } from '../../db/types';
import {
  hashPassword,
  verifyPassword,
  signToken,
  signRefreshToken,
  verifyRefreshToken
} from './security';
import { publicUser } from '../../shared/serializers';
import locations = require('../locations/service');
import { sendSms } from '../../services/sms';
import {
  ValidationError,
  UnauthorizedError,
  ConflictError
} from '../../errors';
import type { RegisterInput, LoginInput, ResetInput } from './auth.schema';
export function createAuthService(
  repository: AuthRepository,
  dependencies: { users: UsersService; transaction: Transaction }
) {
  const hashCode = (code: unknown) =>
    crypto
      .createHmac('sha256', process.env.JWT_SECRET!)
      .update(String(code))
      .digest('hex');
  return {
    invalidateResets: repository.invalidateResets,
    cleanupUser: repository.cleanupUser,
    async register(body: RegisterInput) {
      const error = locations.validate(body.governorateId, body.districtId);
      if (error) throw new ValidationError(error);
      try {
        const user = await dependencies.users.createAccount({
          name: body.name,
          phone: body.phone,
          password_hash: hashPassword(body.password),
          blood_type: body.bloodType,
          governorate_id: body.governorateId,
          district_id: body.districtId
        });
        return {
          token: signToken(user.id, user.token_version),
          refreshToken: signRefreshToken(user.id, user.token_version),
          user: publicUser(user)
        };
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
    async login(body: LoginInput) {
      const user = await dependencies.users.byPhone(body.phone);
      if (!user || !verifyPassword(body.password, user.password_hash))
        throw new UnauthorizedError('wrong phone or password');
      return {
        token: signToken(user.id, user.token_version),
        refreshToken: signRefreshToken(user.id, user.token_version),
        user: publicUser(user)
      };
    },
    async refresh(refreshToken: string) {
      const payload = verifyRefreshToken(refreshToken);
      if (!payload) throw new UnauthorizedError('invalid refresh token');
      const user = await dependencies.users.find(payload.userId);
      if (!user || user.token_version !== payload.version)
        throw new UnauthorizedError('invalid refresh token');
      return {
        token: signToken(user.id, user.token_version),
        refreshToken: signRefreshToken(user.id, user.token_version),
        user: publicUser(user)
      };
    },
    async forgot(phone: string) {
      const user = await dependencies.users.byPhone(phone);
      if (!user || (await repository.recent(user.id)) >= 3) return { ok: true };
      const code = String(crypto.randomInt(0, 1000000)).padStart(6, '0');
      await dependencies.transaction(async (query) => {
        await repository.invalidateResets(user.id, query);
        await repository.create(
          user.id,
          hashCode(code),
          new Date(Date.now() + 10 * 60 * 1000),
          query
        );
      });
      try {
        await sendSms(
          phone,
          'كود استرجاع كلمة السر: ' + code + ' (صالح 10 دقايق)'
        );
      } catch (error) {
        console.error(
          'sms failed',
          error instanceof Error ? error.message : String(error)
        );
      }
      return process.env.NODE_ENV === 'test'
        ? { ok: true, devCode: code }
        : { ok: true };
    },
    async reset(body: ResetInput) {
      const fail = () => new ValidationError('invalid or expired code');
      const user = await dependencies.users.byPhone(body.phone);
      if (!user) throw fail();
      const reset = await repository.latest(user.id);
      if (
        !reset ||
        new Date(reset.expires_at) <= new Date() ||
        reset.attempts >= 5
      )
        throw fail();
      if (
        !crypto.timingSafeEqual(
          Buffer.from(hashCode(body.code), 'hex'),
          Buffer.from(reset.code_hash, 'hex')
        )
      ) {
        await repository.failed(reset.id);
        throw fail();
      }
      const changed = await dependencies.transaction(async (query) => {
        if (!(await repository.claim(reset.id, query))) return false;
        await dependencies.users.password(
          user.id,
          hashPassword(body.newPassword),
          undefined,
          query
        );
        await repository.invalidateResets(user.id, query);
        return true;
      });
      if (!changed) throw fail();
      return { ok: true };
    }
  };
}
export type AuthService = ReturnType<typeof createAuthService>;
