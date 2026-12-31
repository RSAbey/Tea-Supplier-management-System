import type { MyTrip } from '@tea/shared';
import type { QueueItem } from './queue.ts';

/** Stops that are finished on this phone, although the server does not know it yet. */
export function doneOnPhone(trip: MyTrip['trip'], items: readonly QueueItem[]): Set<string> {
  const waiting = items.filter((item) => !item.refused);
  return new Set(
    trip?.stops
      .filter((stop) => stop.status === 'ON_THE_WAY')
      .filter((stop) => waiting.some((item) => item.target === (item.kind === 'missed' ? stop.id : stop.supplierId)))
      .map((stop) => stop.id),
  );
}
