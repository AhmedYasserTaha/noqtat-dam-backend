import type { createReportsRepository } from './reports.repository';
import type { ReportInput } from './reports.schema';
import { NotFoundError, ValidationError } from '../../errors';
export function createReportsService(
  repository: ReturnType<typeof createReportsRepository>,
  findPost?: (id: string) => Promise<{ id: number; author_id: number } | null>
) {
  return {
    cleanupUser: repository.removeForUser,
    hiddenIds: repository.hiddenIds,
    removeForPost: repository.removeForPost,
    async report(id: string, userId: number, input: ReportInput) {
      if (!/^\d+$/.test(id)) throw new NotFoundError('post not found');
      const post = await findPost!(id);
      if (!post) throw new NotFoundError('post not found');
      if (post.author_id === userId)
        throw new ValidationError('cannot report your own post');
      const existing = await repository.existing(post.id, userId);
      if (!existing)
        await repository.insert(
          post.id,
          userId,
          input.reason,
          input.details?.trim() || null
        );
      return { existing };
    }
  };
}
