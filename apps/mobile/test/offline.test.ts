import type { PickupStatus, PickupView, Position, TripView } from '@tea/shared';
import { describe, expect, it, vi } from 'vitest';
import { doneOnPhone } from '../src/lib/on-phone.ts';
import { PositionSender, type PointStore } from '../src/lib/positions.ts';
import { SendQueue, type NewItem, type QueueItem, type QueueStore } from '../src/lib/queue.ts';
import { RequestError } from '../src/lib/request.ts';

const me = { token: 't', user: { id: 'sunil' } };
const disk = () => {
  const rows = new Map<string, QueueItem>();
  const store: QueueStore = {
    all: () => [...rows.values()].reverse(), // A database gives no promise about order.
    put: (item) => void rows.set(item.id, item),
    remove: (id) => void rows.delete(id),
  };
  return store;
};
let n = 0;
const make = (store: QueueStore, send: (item: QueueItem) => Promise<unknown>) => new SendQueue(store, send, () => `id-${++n}`, () => 1000);
const weight = (target: string, grossGrams = 5000): NewItem => ({ kind: 'reading', target, name: target, body: { supplierId: target, grossGrams, sackCount: 1 } });
const targets = (queue: SendQueue) => queue.items().map((i) => i.target);

describe('weights saved on the phone', () => {
  it('survive a restart, and are then sent in order with the same id', async () => {
    const store = disk();
    const offline = make(store, () => Promise.reject(new RequestError('OFFLINE')));
    for (const name of ['a', 'b', 'c']) offline.add('sunil', weight(name));
    expect(await offline.flush(me)).toBe(0);
    const ids = offline.items().map((i) => i.id);

    const sent: string[] = [];
    const later = make(store, async (item) => sent.push(item.id));
    expect(targets(later)).toEqual(['a', 'b', 'c']);
    expect(await later.flush(me)).toBe(3);
    expect(sent).toEqual(ids);
    expect(store.all()).toEqual([]);
  });

  it('keep a refused one for the person to see, and still send the rest', async () => {
    const store = disk();
    const queue = make(store, async (item) => {
      if (item.target === 'a') throw new RequestError('ALREADY_CONFIRMED');
    });
    queue.add('sunil', weight('a'));
    queue.add('sunil', weight('b'));
    await queue.flush(me);
    expect(queue.items()).toMatchObject([{ target: 'a', refused: 'ALREADY_CONFIRMED' }]);
    expect(make(store, vi.fn()).items()).toMatchObject([{ target: 'a', refused: 'ALREADY_CONFIRMED' }]);
  });

  it('never throw a weight away because the server is broken or the session ended', async () => {
    for (const code of ['SERVER_ERROR', 'NOT_SIGNED_IN', 'TOO_MANY_ATTEMPTS'] as const) {
      const queue = make(disk(), () => Promise.reject(new RequestError(code)));
      queue.add('sunil', weight('a'));
      await queue.flush(me);
      expect(queue.items()).toMatchObject([{ refused: null }]);
    }
  });

  it('keep corrections behind the first weight for the same supplier', async () => {
    const sent: unknown[] = [];
    const queue = make(disk(), async (item) => {
      if (item.target === 'a') throw new RequestError('SERVER_ERROR');
      sent.push(item.target);
    });
    queue.add('sunil', weight('a', 5000));
    queue.add('sunil', weight('b'));
    queue.add('sunil', weight('a', 6000));
    await queue.flush(me);
    expect(sent).toEqual(['b']);
    expect(targets(queue)).toEqual(['a', 'a']);
  });

  it('are never sent under another person’s name', async () => {
    const send = vi.fn(async () => {});
    const queue = make(disk(), send);
    queue.add('sunil', weight('a'));
    await queue.flush({ token: 'k', user: { id: 'kamal' } });
    expect(send).not.toHaveBeenCalled();
    expect(targets(queue)).toEqual(['a']);
  });

  it('are sent once when two things ask at the same moment', async () => {
    const send = vi.fn(async () => {});
    const queue = make(disk(), send);
    queue.add('sunil', weight('a'));
    await Promise.all([queue.flush(me), queue.flush(me)]);
    expect(send).toHaveBeenCalledTimes(1);
  });
});

describe('positions during a trip', () => {
  const setup = (send: (points: Position[]) => Promise<unknown>) => {
    let points: Position[] = [];
    const store: PointStore = {
      add: (p) => void points.push(p),
      oldest: (limit) => points.slice(0, limit),
      removeUntil: (at) => void (points = points.filter((p) => p.recordedAt > at)),
    };
    let clock = 1_000_000;
    const sender = new PositionSender(store, send, () => clock);
    const add = (seconds: number) => {
      clock = 1_000_000 + seconds * 1000;
      return sender.add([{ lat: 6.25, lng: 80.5, recordedAt: new Date(clock).toISOString() }], me);
    };
    return { add, left: () => points.length };
  };

  it('are thinned, and wait on the phone until there is signal', async () => {
    let online = false;
    const sizes: number[] = [];
    const { add, left } = setup(async (points) => {
      if (!online) throw new RequestError('OFFLINE');
      sizes.push(points.length);
    });
    for (let s = 0; s < 120; s += 5) await add(s);
    expect(left()).toBe(8); // One each 15 seconds.
    online = true;
    expect(await add(150)).toBe(true);
    expect(sizes).toEqual([9]);
    expect(left()).toBe(0);
  });

  it('are sent in parts after a long time without signal', async () => {
    let online = false;
    const sizes: number[] = [];
    const { add } = setup(async (points) => {
      if (!online) throw new RequestError('OFFLINE');
      sizes.push(points.length);
    });
    for (let i = 0; i < 1100; i++) await add(i * 15);
    online = true;
    await add(1100 * 15 + 30);
    expect(sizes).toEqual([500, 500, 101]);
  });

  it('stop when the trip has ended', async () => {
    const { add, left } = setup(() => Promise.reject(new RequestError('NO_ACTIVE_TRIP')));
    expect(await add(0)).toBe(false);
    expect(left()).toBe(0);
  });
});

describe('stops finished on the phone', () => {
  const stop = (id: string, status: PickupStatus) => ({ id, supplierId: `s-${id}`, status }) as PickupView;
  const trip = { stops: [stop('1', 'ON_THE_WAY'), stop('2', 'ON_THE_WAY'), stop('3', 'COLLECTED')] } as TripView;
  const item = (over: Partial<QueueItem>) => ({ kind: 'reading', target: 's-1', refused: null, ...over }) as QueueItem;

  it('count a waiting weight or a missed stop, but not a refused one', () => {
    expect([...doneOnPhone(trip, [item({}), item({ kind: 'missed', target: '2' })])]).toEqual(['1', '2']);
    expect(doneOnPhone(trip, [item({ refused: 'TOO_LATE' })]).size).toBe(0);
    expect(doneOnPhone(null, [item({})]).size).toBe(0);
  });
});
