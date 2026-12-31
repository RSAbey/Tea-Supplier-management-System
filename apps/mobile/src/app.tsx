import { NotoSans_400Regular } from '@expo-google-fonts/noto-sans/400Regular';
import { NotoSans_700Bold } from '@expo-google-fonts/noto-sans/700Bold';
import { NotoSansSinhala_400Regular } from '@expo-google-fonts/noto-sans-sinhala/400Regular';
import { NotoSansSinhala_700Bold } from '@expo-google-fonts/noto-sans-sinhala/700Bold';
import { NotoSansTamil_400Regular } from '@expo-google-fonts/noto-sans-tamil/400Regular';
import { NotoSansTamil_700Bold } from '@expo-google-fonts/noto-sans-tamil/700Bold';
import { createAsyncStoragePersister } from '@tanstack/query-async-storage-persister';
import { focusManager, type Query, QueryCache, QueryClient, useQuery } from '@tanstack/react-query';
import { PersistQueryClientProvider } from '@tanstack/react-query-persist-client';
import type { UserView } from '@tea/shared';
import { useFonts } from 'expo-font';
import { StatusBar } from 'expo-status-bar';
import { useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { AppState } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { api } from './lib/api.ts';
import './lib/i18n.ts';
import { RequestError } from './lib/request.ts';
import { getSession, setSession, useSession, type SignedIn } from './lib/session.ts';
import { cacheStorage } from './lib/store';
import { useSending } from './lib/sync.ts';
import { CollectorHome } from './screens/collector.tsx';
import { NewPassword, SignIn } from './screens/sign-in.tsx';
import { SupplierHome } from './screens/supplier.tsx';
import { Home } from './ui/screen.tsx';
import { T } from './ui/ui.tsx';

/** The last answers stay on the phone for two days, so the app opens with something without signal. */
const KEEP_MS = 2 * 86_400_000;
const client = new QueryClient({
  queryCache: new QueryCache({
    // The factory may have reset the password. Unsent weights stay on the phone until the person is back.
    onError: (error) => {
      if (error instanceof RequestError && error.code === 'NOT_SIGNED_IN') setSession(null);
    },
  }),
  defaultOptions: {
    // The request itself finds out whether there is signal, and the app then says so.
    queries: { networkMode: 'always', gcTime: KEEP_MS, retry: 1 },
    mutations: { networkMode: 'always' },
  },
});
const persister = createAsyncStoragePersister({
  storage: cacheStorage,
  // Without signal the newest request has failed, but the answer before it is still worth keeping.
  serialize: (saved) => {
    const queries = saved.clientState.queries.map((query) => ({ ...query, state: { ...query.state, status: 'success' as const, error: null } }));
    return JSON.stringify({ ...saved, clientState: { ...saved.clientState, queries } });
  },
});
const dehydrateOptions = { shouldDehydrateQuery: (query: Query) => query.state.data !== undefined };

AppState.addEventListener('change', (state) => focusManager.setFocused(state === 'active'));

export function App() {
  const [ready, error] = useFonts({
    NotoSans_400Regular,
    NotoSans_700Bold,
    NotoSansSinhala_400Regular,
    NotoSansSinhala_700Bold,
    NotoSansTamil_400Regular,
    NotoSansTamil_700Bold,
  });
  if (!ready && !error) return null;
  return (
    <SafeAreaProvider>
      <StatusBar style="dark" />
      <PersistQueryClientProvider client={client} persistOptions={{ persister, maxAge: KEEP_MS, dehydrateOptions }}>
        <Start />
      </PersistQueryClientProvider>
    </SafeAreaProvider>
  );
}

function Start() {
  const session = useSession();
  if (!session) return <SignIn />;
  if (session.user.mustChangePassword) return <NewPassword session={session} />;
  return <SignedInHome key={session.user.id} session={session} />;
}

function SignedInHome({ session }: { session: SignedIn }) {
  const { t } = useTranslation();
  useSending();
  // Picks up a new name or a password reset. The app does not wait for it.
  const me = useQuery({ queryKey: ['me'], queryFn: () => api.get<UserView>('/auth/me'), staleTime: 60_000 });
  useEffect(() => {
    const now = getSession();
    if (me.data && now && me.data.id === now.user.id && JSON.stringify(me.data) !== JSON.stringify(now.user)) {
      setSession({ ...now, user: me.data });
    }
  }, [me.data]);
  const { user } = session;
  if (user.role === 'SUPPLIER') return <SupplierHome user={user} />;
  if (user.role === 'COLLECTOR') return <CollectorHome user={user} />;
  return (
    <Home user={user}>
      <T>{t('useWebsite')}</T>
    </Home>
  );
}
