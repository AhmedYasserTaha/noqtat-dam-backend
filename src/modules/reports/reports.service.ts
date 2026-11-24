import type {createReportsRepository} from './reports.repository';
export function createReportsService(repository:ReturnType<typeof createReportsRepository>){return {cleanupUser:repository.removeForUser,hiddenIds:repository.hiddenIds,removeForPost:repository.removeForPost};}
