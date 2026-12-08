import { z } from 'zod';
export const postBodySchema = z.object({
  text: z
    .string({ error: 'text is required (max 1000 characters)' })
    .refine(
      (v) => v.trim().length > 0 && v.length <= 1000,
      'text is required (max 1000 characters)'
    )
});
export const reactionSchema = z.object({
  reaction: z
    .enum(['like', 'dislike'], {
      error: 'reaction must be like, dislike or null'
    })
    .nullable()
});
export const postsQuerySchema = z.object({
  page: z.string().regex(/^\d+$/, 'invalid page').optional(),
  before: z.string().regex(/^\d+$/, 'invalid before').optional(),
  limit: z.string().optional()
});
export type PostBody = z.infer<typeof postBodySchema>;
export type Reaction = z.infer<typeof reactionSchema>['reaction'];
export type PostsQuery = z.infer<typeof postsQuerySchema>;
