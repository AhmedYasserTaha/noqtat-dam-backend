import type { createUsersRepository } from './users.repository';
export function createUsersService(repository: ReturnType<typeof createUsersRepository>) {
 return { tokens:repository.tokens, clearToken:repository.clearToken, byIds: repository.byIds, notificationRecipients: repository.recipients };
}
export type UsersService = ReturnType<typeof createUsersService>;
