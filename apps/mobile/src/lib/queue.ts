import type { ErrorCode, MissedReason } from '@tea/shared';
import { isTemporary, RequestError } from './request.ts';

export interface Session {
  token: string;
  user: { id: string };
}
type Work =
  | { kind: 'reading'; body: { supplierId?: string; grossGrams: number; sackCount: number; sacksGiven?: number } }
  | { kind: 'missed'; body: { reason: MissedReason } };
export type QueueItem = Work & {
  id: string;
  userId: string;
  /** The supplier for a weight, or the stop for a missed one. */
  target: string;
  /** Who it is about, for the person to read. */
  name: string;
  at: number;
  /** Set when the server refused it. It then stays here until the person has seen it. */
  refused: ErrorCode | null;
};
export type NewItem = Work & Pick<QueueItem, 'target' | 'name'>;

export interface QueueStore {
  all(): QueueItem[];
  put(item: QueueItem): void;
  remove(id: string): void;
}

/**
 * Weights and missed stops are saved on the phone first and then sent, in order.
 * They leave the phone only when the server has them, or when the person removes a refused one.
 */
export class SendQueue {
  private list: readonly QueueItem[];
  private readonly listeners = new Set<() => void>();
  private running: Promise<number> | null = null;

  constructor(
    private readonly store: QueueStore,
    private readonly send: (item: QueueItem, session: Session) => Promise<unknown>,
    private readonly newId: () => string,
    private readonly now: () => number = Date.now,
  ) {
    this.list = store.all().sort((a, b) => a.at - b.at);
  }

  readonly items = (): readonly QueueItem[] => this.list;
  readonly subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };

  add(userId: string, work: NewItem): void {
    // Keeps the order even if the phone's clock was moved back.
    const at = Math.max(this.now(), (this.list.at(-1)?.at ?? 0) + 1);
    this.put({ ...work, id: this.newId(), userId, at, refused: null });
  }

  retry(id: string): void {
    const item = this.list.find((i) => i.id === id);
    if (item) this.put({ ...item, refused: null });
  }

  remove(id: string): void {
    this.store.remove(id);
    this.change(this.list.filter((i) => i.id !== id));
  }

  /** Sends what is waiting for this person, and says how many the server answered. */
  flush(session: Session): Promise<number> {
    this.running ??= this.sendAll(session).finally(() => {
      this.running = null;
    });
    return this.running;
  }

  private async sendAll(session: Session): Promise<number> {
    let answered = 0;
    // When one item cannot be sent now, later ones for the same target wait, so they stay in order.
    const stuck = new Set<string>();
    const tried = new Set<string>();
    for (;;) {
      const item = this.list.find(
        (i) => i.userId === session.user.id && !i.refused && !tried.has(i.id) && !stuck.has(i.target),
      );
      if (!item) return answered;
      tried.add(item.id);
      try {
        await this.send(item, session);
        this.remove(item.id);
        answered++;
      } catch (error) {
        if (!isTemporary(error)) {
          this.put({ ...item, refused: (error as RequestError).code as ErrorCode });
          answered++;
        } else if (error instanceof RequestError && error.code !== 'SERVER_ERROR') {
          return answered; // No signal, or signed out: the rest would fail in the same way.
        } else {
          stuck.add(item.target);
        }
      }
    }
  }

  private put(item: QueueItem): void {
    this.store.put(item);
    const known = this.list.some((i) => i.id === item.id);
    this.change(known ? this.list.map((i) => (i.id === item.id ? item : i)) : [...this.list, item]);
  }

  private change(list: readonly QueueItem[]): void {
    this.list = list;
    for (const listener of this.listeners) listener();
  }
}
