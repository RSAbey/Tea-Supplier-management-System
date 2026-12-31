import { lazy, Suspense } from 'react';
import { useTranslation } from 'react-i18next';
import { useMe } from './lib/session.ts';
import { CollectorHome } from './pages/collector.tsx';
import { SupplierHome } from './pages/supplier.tsx';
import { NewPassword, SignIn } from './pages/sign-in.tsx';
import { Button, ErrorNote, Loading } from './ui/ui.tsx';

/** Loaded only for staff, so suppliers on slow connections do not download the dashboard. */
const DashboardRoutes = lazy(() => import('./pages/dashboard-routes.tsx'));

export function App() {
  const { t } = useTranslation();
  const me = useMe();
  if (me.isPending) return <Loading />;
  if (me.isError) {
    return (
      <main className="mx-auto flex max-w-md flex-col gap-4 p-6">
        <ErrorNote error={me.error} />
        <Button large onClick={() => void me.refetch()}>
          {t('tryAgain')}
        </Button>
      </main>
    );
  }
  if (!me.data) return <SignIn />;
  if (me.data.mustChangePassword) return <NewPassword />;
  if (me.data.role === 'SUPPLIER') return <SupplierHome me={me.data} />;
  if (me.data.role === 'COLLECTOR') return <CollectorHome me={me.data} />;
  return (
    <Suspense fallback={<Loading />}>
      <DashboardRoutes me={me.data} />
    </Suspense>
  );
}
