import { z } from 'zod';
export const notificationsQuerySchema = z.object({
  page: z.string().regex(/^\d+$/, 'invalid page').optional(),
  before: z.string().regex(/^\d+$/, 'invalid before').optional(),
  limit: z.string().optional()
});
export const readNotificationsSchema = z
  .object({ all: z.unknown().optional(), ids: z.unknown().optional() })
  .refine(
    (v) =>
      v.all === true ||
      (Array.isArray(v.ids) &&
        v.ids.length > 0 &&
        v.ids.length <= 100 &&
        v.ids.every(Number.isInteger)),
    'send { all: true } or { ids: [...] }'
  )
  .transform((v) => ({
    all: v.all === true,
    ids: Array.isArray(v.ids)
      ? v.ids.filter((id): id is number => typeof id === 'number')
      : []
  }));
export type NotificationsQuery = z.infer<typeof notificationsQuerySchema>;
export type ReadNotifications = z.infer<typeof readNotificationsSchema>;
