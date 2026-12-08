import { z } from 'zod';
export const adminLoginSchema = z
  .object({
    username: z.string().trim().min(1).optional(),
    phone: z.string().trim().min(1).optional(),
    password: z.string({ error: 'invalid credentials' })
  })
  .refine((v) => Boolean(v.username || v.phone), 'invalid credentials')
  .transform((v) => ({
    identifier: (v.username || v.phone)!,
    password: v.password
  }));
export const adminQuerySchema = z.object({
  search: z
    .preprocess(
      (v) => (typeof v === 'string' ? v.trim() : ''),
      z.string().max(100, 'invalid query')
    )
    .default(''),
  before: z
    .string()
    .regex(/^[1-9]\d{0,9}$/, 'invalid query')
    .optional(),
  page: z.string().regex(/^\d+$/, 'invalid page').optional(),
  limit: z.string().regex(/^\d{1,3}$/, 'invalid limit').optional(),
  governorateId: z.string().trim().min(1).max(32).optional(),
  status: z
    .enum(['all', 'open', 'fulfilled', 'cancelled', 'expired'], {
      error: 'invalid status'
    })
    .default('all')
});
export type AdminQuery = z.infer<typeof adminQuerySchema>;
export type AdminLogin = z.infer<typeof adminLoginSchema>;
