import type { UserView } from '@tea/shared';
import { useSyncExternalStore } from 'react';
import { secrets } from './store';

export interface SignedIn {
  token: string;
  user: UserView;
}
const KEY = 'session';
const listeners = new Set<() => void>();
const saved = secrets.get(KEY);
let current: SignedIn | null = saved ? (JSON.parse(saved) as SignedIn) : null;

export const getSession = (): SignedIn | null => current;

export function setSession(next: SignedIn | null): void {
  current = next;
  if (next) secrets.set(KEY, JSON.stringify(next));
  else void secrets.remove(KEY);
  for (const listener of listeners) listener();
}

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};
export const useSession = (): SignedIn | null => useSyncExternalStore(subscribe, getSession);
