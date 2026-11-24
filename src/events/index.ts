import { EventEmitter } from 'node:events';
export interface RequestEvent {
  id: number;
  authorId: number;
  actorId: number;
  actorName: string;
  bloodType: string;
  bagsNeeded: number;
  hospitalName: string;
  governorateId: string;
  districtId?: string;
  urgency?: string;
  bagsCollected?: number;
  recipients?: number[];
}
export interface EventMap {
  'request.created': RequestEvent;
  'request.fulfilled': RequestEvent;
  'request.cancelled': RequestEvent;
  'request.pledged': RequestEvent;
  'request.donated': RequestEvent;
  'request.confirmed': RequestEvent;
  'request.covered': RequestEvent;
}
export function createEvents() {
  const emitter = new EventEmitter();
  const pending = new Set<Promise<void>>();
  return {
    on<K extends keyof EventMap>(
      event: K,
      listener: (payload: EventMap[K]) => Promise<void>
    ): void {
      emitter.on(event, (payload: EventMap[K]) => {
        const task = Promise.resolve()
          .then(() => listener(payload))
          .catch((error: unknown) => {
            console.error(
              'event listener failed',
              error instanceof Error ? error.message : String(error)
            );
          })
          .finally(() => pending.delete(task));
        pending.add(task);
      });
    },
    emit<K extends keyof EventMap>(event: K, payload: EventMap[K]): void {
      emitter.emit(event, payload);
    },
    async settle(): Promise<void> {
      while (pending.size) await Promise.all([...pending]);
    }
  };
}
export type Events = ReturnType<typeof createEvents>;
