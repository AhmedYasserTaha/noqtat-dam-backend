import { z } from 'zod';
import { BLOOD_TYPES } from '../../shared/validation';
import { normalizePhone } from '../auth/security';
export const profileSchema = z.object({
  name: z
    .string({ error: 'invalid name' })
    .trim()
    .min(1, 'invalid name')
    .optional(),
  phone: z
    .unknown()
    .transform(normalizePhone)
    .refine((v) => v !== null, 'invalid phone number')
    .transform((v) => v!)
    .optional(),
  bloodType: z
    .string({ error: 'invalid bloodType' })
    .refine((v) => BLOOD_TYPES.includes(v), 'invalid bloodType')
    .optional(),
  governorateId: z.string().nullable().optional(),
  districtId: z.string().nullable().optional(),
  isAvailable: z.boolean({ error: 'invalid isAvailable' }).optional(),
  notificationsEnabled: z
    .boolean({ error: 'invalid notificationsEnabled' })
    .optional(),
  lastDonationAt: z
    .union([z.string(), z.number(), z.null()])
    .refine(
      (v) => v === null || !Number.isNaN(Date.parse(String(v))),
      'invalid lastDonationAt'
    )
    .refine(
      (v) => v === null || Date.parse(String(v)) <= Date.now(),
      'lastDonationAt is in the future'
    )
    .optional(),
  donationsCount: z
    .number({ error: 'invalid donationsCount' })
    .int('invalid donationsCount')
    .min(0, 'invalid donationsCount')
    .max(1000, 'invalid donationsCount')
    .optional()
});
export const fcmTokenSchema = z.object({
  fcmToken: z
    .string({ error: 'invalid fcmToken' })
    .refine((v) => !!v.trim(), 'invalid fcmToken')
    .nullable()
});
export const changePasswordSchema = z.object({
  currentPassword: z.unknown().optional(),
  newPassword: z
    .string({ error: 'password must be at least 8 characters' })
    .min(8, 'password must be at least 8 characters')
});
export type ProfileInput = z.infer<typeof profileSchema>;
export type FcmTokenInput = z.infer<typeof fcmTokenSchema>;
export type ChangePasswordInput = z.infer<typeof changePasswordSchema>;
