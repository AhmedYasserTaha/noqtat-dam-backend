import { z } from 'zod';

const text = (max: number, message: string) =>
  z.string({ error: message }).trim().min(1, message).max(max, message);

const optionalText = (max: number, message: string) =>
  z
    .string({ error: message })
    .trim()
    .max(max, message)
    .nullish()
    .transform((v) => (v && v.length ? v : null));

export const contactCreateSchema = z.object({
  name: text(120, 'invalid name'),
  email: z
    .string({ error: 'invalid email' })
    .trim()
    .max(160, 'invalid email')
    .email('invalid email')
    .nullish()
    .transform((v) => (v && v.length ? v : null)),
  phone: optionalText(30, 'invalid phone'),
  message: text(3000, 'invalid contact message'),
  imageDataUrl: z
    .string({ error: 'invalid image' })
    .trim()
    .min(1, 'invalid image')
    .optional()
});

export const contactAdminQuerySchema = z.object({
  status: z.enum(['all', 'open', 'replied', 'closed']).optional().default('all'),
  search: z.string().trim().max(200).optional().default('')
});

export const contactReplySchema = z.object({
  reply: text(3000, 'invalid reply'),
  status: z.enum(['replied', 'closed'], { error: 'invalid status' }).optional().default('replied')
});

export const contactIdSchema = z.object({
  id: z.string().regex(/^[1-9]\d{0,9}$/, 'invalid id').transform(Number)
});

export type ContactCreate = z.infer<typeof contactCreateSchema>;
export type ContactReply = z.infer<typeof contactReplySchema>;
