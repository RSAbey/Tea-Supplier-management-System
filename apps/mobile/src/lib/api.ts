import { randomUUID } from 'expo-crypto';
import { PositionSender } from './positions.ts';
import { SendQueue } from './queue.ts';
import { request } from './request.ts';
import { getSession } from './session.ts';
import { pointStore, queueStore } from './store';

// Expo writes this address into the app when it is built.
const address = process.env.EXPO_PUBLIC_API_URL;
if (address === undefined && !__DEV__) throw new Error('The app was built without EXPO_PUBLIC_API_URL');
const BASE = address ?? 'http://localhost:3000';

export const api = {
  get: <T>(path: string) => request<T>(BASE, 'GET', path, { token: getSession()?.token }),
  post: <T>(path: string, body: unknown = {}) => request<T>(BASE, 'POST', path, { token: getSession()?.token, body }),
};

export const queue = new SendQueue(
  queueStore,
  (item, { token }) =>
    item.kind === 'reading'
      ? request(BASE, 'POST', '/deliveries/readings', {
          token,
          // Rounded up, so a weight never looks newer than it is.
          body: { ...item.body, secondsAgo: Math.max(0, Math.ceil((Date.now() - item.at) / 1000)) },
          // The same key every time, so a weight that arrived without an answer is not recorded twice.
          headers: { 'Idempotency-Key': item.id },
        })
      : request(BASE, 'POST', `/me/trip/stops/${item.target}/missed`, { token, body: item.body }),
  randomUUID,
);

export const positions = new PositionSender(pointStore, (points, { token }) =>
  request(BASE, 'POST', '/me/trip/positions', { token, body: { points } }),
);
