import type { Position } from '@tea/shared';
import type { Session } from './queue.ts';
import { isTemporary, RequestError } from './request.ts';

const KEEP_EVERY_MS = 15_000;
const SEND_EVERY_MS = 30_000;
const PER_REQUEST = 500;

export interface PointStore {
  add(point: Position): void;
  oldest(limit: number): Position[];
  /** Removes everything up to and including this time. */
  removeUntil(recordedAt: string): void;
}

/** Keeps the collector's positions on the phone and sends them in batches. */
export class PositionSender {
  private lastKept = 0;
  private lastSent = 0;
  private sending = false;

  constructor(
    private readonly store: PointStore,
    private readonly send: (points: Position[], session: Session) => Promise<unknown>,
    private readonly now: () => number = Date.now,
  ) {}

  /** Returns false when the trip has ended on the server, so the phone can stop measuring. */
  async add(points: Position[], session: Session): Promise<boolean> {
    for (const point of points) {
      const at = Date.parse(point.recordedAt);
      if (Math.abs(at - this.lastKept) < KEEP_EVERY_MS) continue;
      this.lastKept = at;
      this.store.add(point);
    }
    if (this.sending || this.now() - this.lastSent < SEND_EVERY_MS) return true;
    this.sending = true;
    this.lastSent = this.now();
    try {
      for (;;) {
        const batch = this.store.oldest(PER_REQUEST);
        if (batch.length === 0) return true;
        try {
          await this.send(batch, session);
        } catch (error) {
          if (isTemporary(error)) return true;
          this.store.removeUntil(batch.at(-1)!.recordedAt);
          return !(error instanceof RequestError && error.code === 'NO_ACTIVE_TRIP');
        }
        this.store.removeUntil(batch.at(-1)!.recordedAt);
      }
    } finally {
      this.sending = false;
    }
  }
}
