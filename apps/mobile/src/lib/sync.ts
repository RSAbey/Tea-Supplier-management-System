import { useQueryClient } from '@tanstack/react-query';
import { addNetworkStateListener } from 'expo-network';
import { useCallback, useEffect, useSyncExternalStore } from 'react';
import { AppState } from 'react-native';
import { queue } from './api.ts';
import type { NewItem, QueueItem } from './queue.ts';
import { getSession, useSession } from './session.ts';

const RETRY_MS = 15_000;

/** This person's records that have not reached the server, or were refused. */
export function useQueue() {
  const session = useSession();
  const all = useSyncExternalStore(queue.subscribe, queue.items);
  const client = useQueryClient();
  const send = useCallback(async () => {
    const now = getSession();
    if (!now || (await queue.flush(now)) === 0) return;
    await Promise.all(['deliveries', 'trip', 'account'].map((key) => client.invalidateQueries({ queryKey: [key] })));
  }, [client]);
  const items: QueueItem[] = all.filter((item) => item.userId === session?.user.id);
  return {
    waiting: items.filter((item) => !item.refused),
    refused: items.filter((item) => item.refused),
    send,
    /** Saves on the phone at once, then sends it if there is signal. */
    add: (work: NewItem) => {
      if (!session) return;
      queue.add(session.user.id, work);
      void send();
    },
    retry: (id: string) => {
      queue.retry(id);
      void send();
    },
    remove: (id: string) => queue.remove(id),
  };
}

/** Tries again when signal returns, when the app is opened, and every few seconds in between. */
export function useSending(): void {
  const { waiting, send } = useQueue();
  const any = waiting.length > 0;
  useEffect(() => {
    if (!any) return;
    void send();
    const timer = setInterval(() => void send(), RETRY_MS);
    const network = addNetworkStateListener((state) => state.isConnected && void send());
    const app = AppState.addEventListener('change', (state) => state === 'active' && void send());
    return () => {
      clearInterval(timer);
      network.remove();
      app.remove();
    };
  }, [any, send]);
}
