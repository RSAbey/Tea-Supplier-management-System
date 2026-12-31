import { useQuery, useQueryClient } from '@tanstack/react-query';
import type { FactoryView, UserView } from '@tea/shared';
import { api, RequestError } from './api.ts';

const KEY = ['me'];

/** The signed-in person, or null. */
export const useMe = () =>
  useQuery({
    queryKey: KEY,
    queryFn: () =>
      api.get<UserView>('/auth/me').catch((error: unknown) => {
        if (error instanceof RequestError && error.code === 'NOT_SIGNED_IN') return null;
        throw error;
      }),
    staleTime: 60_000,
  });

export function useSetMe() {
  const client = useQueryClient();
  return (user: UserView | null) => {
    // Another person may use this computer next, so nothing they saw may stay behind.
    // The query for the person stays, because the page is watching it.
    client.removeQueries({ predicate: (query) => query.queryKey[0] !== KEY[0] });
    client.setQueryData(KEY, user);
  };
}

export const useFactories = () =>
  useQuery({ queryKey: ['factories'], queryFn: () => api.get<FactoryView[]>('/factories'), staleTime: 60_000 });
