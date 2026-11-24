import { z } from 'zod';
import { normalizePhone } from '../auth/security';
export const adminLoginSchema = z.object({
  phone: z
    .unknown()
    .transform(normalizePhone)
    .refine((v) => v !== null, 'invalid credentials')
    .transform((v) => v!),
  password: z.string({ error: 'invalid credentials' })
});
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
  status: z
    .enum(['all', 'open', 'fulfilled', 'cancelled', 'expired'], {
      error: 'invalid status'
    })
    .default('all')
});
export type AdminQuery = z.infer<typeof adminQuerySchema>;
export type AdminLogin = z.infer<typeof adminLoginSchema>;
