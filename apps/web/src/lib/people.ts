import { useInfiniteQuery } from '@tanstack/react-query';
import type { Page } from '@tea/shared';
import { api } from './api.ts';

/** A searchable list of people in one factory, loaded a page at a time. */
export function usePeople<T>(kind: 'suppliers' | 'collectors' | 'staff', factoryId: string, q = '') {
  const query = useInfiniteQuery({
    queryKey: [kind, factoryId, q, 'pages'],
    queryFn: ({ pageParam }) => api.get<Page<T>>(`/${kind}`, { factoryId, q, cursor: pageParam }),
    initialPageParam: null as string | null,
    getNextPageParam: (page) => page.nextCursor,
  });
  return { ...query, items: query.data?.pages.flatMap((page) => page.items) };
}
