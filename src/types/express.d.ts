import type { UserRow } from '../modules/users/users.types';
declare global {
  namespace Express {
    interface Request {
      user: UserRow;
    }
  }
}
export {};
