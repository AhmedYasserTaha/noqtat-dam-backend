import { z } from 'zod';
import locations = require('../locations/service');
const text = (max: number, message: string) =>
  z.string({ error: message }).trim().min(1, message).max(max, message);
const optionalText = (max: number, message: string) =>
  z
    .string({ error: message })
    .trim()
    .max(max, message)
    .nullish()
    .transform((v) => v || null);
const url = z
  .string({ error: 'invalid image url' })
  .trim()
  .max(500, 'invalid image url')
  .nullish()
  .transform((v) => v || null)
  .refine((v) => v === null || /^https:\/\/\S+$/.test(v), 'invalid image url');
const amount = (message: string) =>
  z.number({ error: message }).int(message).min(0, message).max(100_000_000, message);
export const donationIdSchema = z.object({
  id: z.string().regex(/^[1-9]\d{0,9}$/, 'invalid id').transform(Number)
});
export const donationsQuerySchema = z.object({
  page: z.string().regex(/^\d+$/, 'invalid page').optional(),
  before: z.string().regex(/^\d+$/, 'invalid before').optional(),
  limit: z.string().regex(/^\d{1,3}$/, 'invalid limit').optional()
});
export const tickerQuerySchema = z.object({
  limit: z.string().regex(/^\d{1,3}$/, 'invalid limit').optional()
});
const governorate = z
  .string({ error: 'invalid governorateId' })
  .nullish()
  .transform((v) => v || null)
  .refine(
    (v) => v === null || locations.describe(v, null).governorate !== null,
    'invalid governorateId'
  );
const base = {
  title: text(120, 'invalid title'),
  description: text(3000, 'invalid description'),
  hospitalName: text(120, 'invalid hospitalName'),
  governorateId: governorate,
  imageUrl: url,
  reportImageUrl: url,
  goalAmount: amount('invalid goalAmount').refine((v) => v > 0, 'invalid goalAmount'),
  transferLabel: optionalText(120, 'invalid transfer details'),
  transferNumber: optionalText(80, 'invalid transfer details'),
  transferType: z
    .enum(['bank', 'vodafone_cash', 'instapay'], {
      error: 'invalid transferType'
    })
    .optional()
    .default('bank'),
  showInTicker: z.boolean({ error: 'invalid showInTicker' }).optional().default(true)
};
export const donationCreateSchema = z.object(base);
export const donationUpdateSchema = z.object({
  ...base,
  collectedAmount: amount('invalid collectedAmount'),
  donorsCount: amount('invalid donorsCount'),
  status: z.enum(['active', 'completed'], { error: 'invalid status' })
});
export const donationUpdateNoteSchema = z.object({
  text: text(1000, 'invalid update text')
});
export type DonationCreate = z.infer<typeof donationCreateSchema>;
export type DonationUpdate = z.infer<typeof donationUpdateSchema>;
