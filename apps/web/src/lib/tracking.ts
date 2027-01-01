import type { Position } from '@tea/shared';
import { useEffect, useState } from 'react';
import { api, RequestError } from './api.ts';

const SEND_EVERY_MS = 30_000;
const KEEP_EVERY_MS = 15_000;
const MOST_KEPT = 500;

/**
 * Sends the collector's place while a trip is running and the page is open.
 * Points wait in memory when there is no signal, and are sent together later.
 */
export function useTracking(active: boolean): { failed: boolean } {
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    if (!active || !navigator.geolocation) return;
    let waiting: Position[] = [];
    let sending = false;
    let lastKept = 0;
    const send = async () => {
      if (sending || waiting.length === 0) return;
      sending = true;
      const batch = waiting;
      try {
        await api.post('/me/trip/positions', { points: batch });
        waiting = waiting.filter((point) => !batch.includes(point));
      } catch (error) {
        // Only a lost connection is worth sending again.
        if (error instanceof RequestError && error.code !== 'OFFLINE') waiting = [];
      } finally {
        sending = false;
      }
    };
    const watch = navigator.geolocation.watchPosition(
      ({ coords, timestamp }) => {
        setFailed(false);
        if (timestamp - lastKept < KEEP_EVERY_MS) return;
        const first = lastKept === 0;
        lastKept = timestamp;
        waiting = [
          ...waiting.slice(1 - MOST_KEPT),
          { lat: coords.latitude, lng: coords.longitude, recordedAt: new Date(timestamp).toISOString() },
        ];
        if (first) void send();
      },
      () => setFailed(true),
      { enableHighAccuracy: true, maximumAge: 10_000 },
    );
    const timer = setInterval(() => void send(), SEND_EVERY_MS);
    return () => {
      navigator.geolocation.clearWatch(watch);
      clearInterval(timer);
    };
  }, [active]);
  return { failed: failed || (active && !navigator.geolocation) };
}

export const whereAmI = (): Promise<{ lat: number; lng: number }> =>
  new Promise((resolve, reject) => {
    if (!navigator.geolocation) return reject(new Error('No location on this device'));
    navigator.geolocation.getCurrentPosition(
      ({ coords }) => resolve({ lat: coords.latitude, lng: coords.longitude }),
      reject,
      { enableHighAccuracy: true, timeout: 20_000 },
    );
  });
