import type { Position } from '@tea/shared';
import { getItem, setItem, deleteItemAsync, AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY } from 'expo-secure-store';
import { openDatabaseSync } from 'expo-sqlite';
import kv from 'expo-sqlite/kv-store';
import type { PointStore } from './positions.ts';
import type { QueueItem, QueueStore } from './queue.ts';

/** What the phone remembers. The browser version, used only for testing, is in store.web.ts. */
const db = openDatabaseSync('tea.db');
db.execSync(`
  PRAGMA journal_mode = WAL;
  CREATE TABLE IF NOT EXISTS queue (id TEXT PRIMARY KEY, item TEXT NOT NULL);
  CREATE TABLE IF NOT EXISTS points (recorded_at TEXT PRIMARY KEY, lat REAL NOT NULL, lng REAL NOT NULL);
`);

export const queueStore: QueueStore = {
  all: () => db.getAllSync<{ item: string }>('SELECT item FROM queue').map((row) => JSON.parse(row.item) as QueueItem),
  put: (item) => void db.runSync('INSERT OR REPLACE INTO queue (id, item) VALUES (?, ?)', item.id, JSON.stringify(item)),
  remove: (id) => void db.runSync('DELETE FROM queue WHERE id = ?', id),
};

export const pointStore: PointStore & { clear(): void } = {
  add: (p) => void db.runSync('INSERT OR IGNORE INTO points (recorded_at, lat, lng) VALUES (?, ?, ?)', p.recordedAt, p.lat, p.lng),
  oldest: (limit) =>
    db.getAllSync<Position>('SELECT recorded_at AS recordedAt, lat, lng FROM points ORDER BY recorded_at LIMIT ?', limit),
  removeUntil: (recordedAt) => void db.runSync('DELETE FROM points WHERE recorded_at <= ?', recordedAt),
  clear: () => void db.runSync('DELETE FROM points'),
};

export const settings = {
  get: (key: string): string | null => kv.getItemSync(key),
  set: (key: string, value: string): void => kv.setItemSync(key, value),
};
/** The last answers from the server, so the app still shows something without signal. */
export const cacheStorage = kv;

/** Kept in the phone's own secure storage. Readable while the phone is locked, because a trip goes on then. */
const secure = { keychainAccessible: AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY };
export const secrets = {
  get: (key: string): string | null => {
    try {
      return getItem(key, secure);
    } catch {
      return null; // The phone could not decrypt it, for example after a restore. The person signs in again.
    }
  },
  set: (key: string, value: string): void => setItem(key, value, secure),
  remove: (key: string): Promise<void> => deleteItemAsync(key, secure),
};
