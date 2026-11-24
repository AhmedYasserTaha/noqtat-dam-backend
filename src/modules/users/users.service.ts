import type { createUsersRepository } from './users.repository';
export function createUsersService(repository: ReturnType<typeof createUsersRepository>) {
 return { byIds: repository.byIds, notificationRecipients: repository.recipients };
}
export type UsersService = ReturnType<typeof createUsersService>;
