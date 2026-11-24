import { z } from 'zod';
export const reportSchema = z.object({
  reason: z.enum(['spam', 'fake', 'abusive', 'sensitive_info', 'other'], {
    error: 'invalid reason'
  }),
  details: z
    .string({ error: 'details must be at most 500 characters' })
    .max(500, 'details must be at most 500 characters')
    .nullable()
    .default(null)
});
export type ReportInput = z.infer<typeof reportSchema>;
