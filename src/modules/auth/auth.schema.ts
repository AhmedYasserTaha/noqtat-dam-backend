import { z } from 'zod';
import { normalizePhone } from './security';
import { BLOOD_TYPES } from '../../shared/validation';
const phone = (message: string) =>
  z
    .unknown()
    .transform(normalizePhone)
    .refine((v) => v !== null, message)
    .transform((v) => v!);
const password = z
  .string({ error: 'password must be at least 8 characters' })
  .min(8, 'password must be at least 8 characters');
export const registerSchema = z.object({
  name: z
    .string({ error: 'name is required' })
    .trim()
    .min(1, 'name is required'),
  phone: phone('invalid phone number'),
  password,
  bloodType: z
    .string({ error: 'invalid bloodType' })
    .refine((v) => BLOOD_TYPES.includes(v), 'invalid bloodType'),
  governorateId: z.string().nullable().default(null),
  districtId: z.string().nullable().default(null)
});
export const loginSchema = z.object({
  phone: phone('phone and password are required'),
  password: z.string({ error: 'phone and password are required' })
});
export const forgotSchema = z.object({ phone: phone('invalid phone number') });
export const resetSchema = z.object({
  phone: phone('phone and code are required'),
  code: z
    .unknown()
    .refine(
      (v) => String(v ?? '').trim().length > 0,
      'phone and code are required'
    ),
  newPassword: password
});
export const refreshSchema = z.object({
  refreshToken: z
    .string({ error: 'invalid refresh token' })
    .trim()
    .min(1, 'invalid refresh token')
});
export type RegisterInput = z.infer<typeof registerSchema>;
export type LoginInput = z.infer<typeof loginSchema>;
export type ResetInput = z.infer<typeof resetSchema>;
export type RefreshInput = z.infer<typeof refreshSchema>;
