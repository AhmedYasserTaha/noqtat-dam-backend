import type {createAuthRepository} from './auth.repository';
export function createAuthService(repository:ReturnType<typeof createAuthRepository>){return {invalidateResets:repository.invalidateResets,cleanupUser:repository.cleanupUser};}
