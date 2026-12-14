import { z } from 'zod';
import { BLOOD_TYPES, URGENCIES } from '../../shared/validation';
import { normalizePhone } from '../auth/security';
import locations = require('../locations/service');
const nonempty = (message: string) =>
  z.string({ error: message }).trim().min(1, message);
const phone = z
  .unknown()
  .transform(normalizePhone)
  .refine((value) => value !== null, 'invalid contactPhone')
  .transform((value) => value!);
export const requestBodySchema = z.object({
  bloodType: z
    .string({ error: 'invalid bloodType' })
    .refine((v) => BLOOD_TYPES.includes(v), 'invalid bloodType'),
  bagsNeeded: z
    .number({ error: 'bagsNeeded must be 1-20' })
    .int('bagsNeeded must be 1-20')
    .min(1, 'bagsNeeded must be 1-20')
    .max(20, 'bagsNeeded must be 1-20'),
  hospitalName: nonempty('hospitalName is required').optional(),
  hospitalId: z
    .number({ error: 'invalid hospitalId' })
    .int('invalid hospitalId')
    .positive('invalid hospitalId')
    .nullable()
    .optional(),
  governorateId: nonempty('governorateId is required'),
  districtId: nonempty('districtId is required').nullable().optional(),
  districtIds: z.array(nonempty('districtId is required')).nullable().optional(),
  urgency: z
    .string({ error: 'invalid urgency' })
    .refine((v) => URGENCIES.includes(v), 'invalid urgency'),
  contactPhone: phone,
  deadline: z
    .union([z.string(), z.number(), z.null()])
    .optional()
    .refine(
      (v) =>
        v === null || v === undefined || !Number.isNaN(Date.parse(String(v))),
      'invalid deadline'
    ),
  bagsCollected: z
    .never({ error: 'bagsCollected cannot be set on create' })
    .optional(),
  notes: z.string({ error: 'invalid notes' }).nullable().optional()
});
export const requestUpdateSchema = requestBodySchema
  .partial()
  .extend({
    bagsCollected: z
      .number({ error: 'bagsCollected must be between 0 and bagsNeeded' })
      .int('bagsCollected must be between 0 and bagsNeeded')
      .optional(),
    status: z
      .enum(['cancelled', 'fulfilled'], {
        error: 'status can only be cancelled or fulfilled'
      })
      .optional()
  });
export const requestQuerySchema = z.object({
  filter: z
    .enum(['all', 'urgent', 'my_blood', 'nearby'], { error: 'invalid filter' })
    .default('all'),
  bloodType: z
    .string()
    .refine((v) => BLOOD_TYPES.includes(v), 'invalid bloodType')
    .optional(),
  urgency: z
    .string()
    .refine((v) => URGENCIES.includes(v), 'invalid urgency')
    .optional(),
  search: z.preprocess(
    (v) => (typeof v === 'string' && v.trim() ? v.trim() : undefined),
    z.string().max(100, 'invalid query').optional()
  ),
  governorateId: z.string().optional(),
  districtId: z.string().optional(),
  scope: z.string().optional(),
  before: z.string().regex(/^\d+$/, 'invalid before').optional(),
  cursor: z
    .string()
    .regex(/^[01]-\d+$/, 'invalid cursor')
    .optional(),
  page: z.string().regex(/^\d+$/, 'invalid page').optional(),
  limit: z.string().optional()
});
export const pageQuerySchema = z.object({
  limit: z.string().optional(),
  cursor: z.string().optional(),
  page: z.string().optional()
});
export const myPledgesQuerySchema = pageQuerySchema.extend({
  status: z.enum(['all', 'on_the_way', 'donated', 'cancelled'], {
    error: 'invalid status'
  }).default('all')
});
export type MyPledgesQuery = z.infer<typeof myPledgesQuerySchema>;
export const mineQuerySchema = z.object({
  limit: z.string().optional(),
  cursor: z.string().optional(),
  page: z.string().optional(),
  tab: z
    .enum(['all', 'active', 'completed', 'cancelled'], { error: 'invalid tab' })
    .default('active')
});
export const idSchema = z.object({ id: z.string() });
export const pledgeSchema = z.object({
  status: z.enum(['donated', 'cancelled'], {
    error: 'status must be donated or cancelled'
  }),
  showInTicker: z.boolean({ error: 'invalid showInTicker' }).optional()
});
export type RequestBody = z.infer<typeof requestBodySchema>;
export type RequestUpdate = z.infer<typeof requestUpdateSchema>;
export type RequestQuery = z.infer<typeof requestQuerySchema>;
export function validateLocation(
  governorateId: string,
  districtId: string | null
): string | null {
  return locations.validate(governorateId, districtId);
}
