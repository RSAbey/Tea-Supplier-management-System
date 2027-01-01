import type { Position } from '@tea/shared';
import type { QueueItem } from './queue.ts';

/** Browser version, only for testing the screens on a computer. The apps on phones use store.ts. */
const read = <T>(key: string): T[] => JSON.parse(localStorage.getItem(key) ?? '[]') as T[];
const write = (key: string, value: unknown) => localStorage.setItem(key, JSON.stringify(value));

export const queueStore: typeof import('./store.ts').queueStore = {
  all: () => read<QueueItem>('queue'),
  put: (item) => write('queue', [...read<QueueItem>('queue').filter((i) => i.id !== item.id), item]),
  remove: (id) => write('queue', read<QueueItem>('queue').filter((i) => i.id !== id)),
};
export const pointStore: typeof import('./store.ts').pointStore = {
  add: (point) => write('points', [...read<Position>('points'), point]),
  oldest: (limit) => read<Position>('points').slice(0, limit),
  removeUntil: (recordedAt) => write('points', read<Position>('points').filter((p) => p.recordedAt > recordedAt)),
  clear: () => localStorage.removeItem('points'),
};
export const settings: typeof import('./store.ts').settings = {
  get: (key) => localStorage.getItem(key),
  set: (key, value) => localStorage.setItem(key, value),
};
export const cacheStorage = localStorage;
export const secrets: typeof import('./store.ts').secrets = {
  get: (key) => localStorage.getItem(key),
  set: (key, value) => localStorage.setItem(key, value),
  remove: async (key) => localStorage.removeItem(key),
};
