import type { UserView } from '@tea/shared';
import { Navigate, Route, Routes } from 'react-router';
import { Collectors } from './collectors.tsx';
import { Dashboard } from './dashboard.tsx';
import { Factories } from './factories.tsx';
import { Prices } from './prices.tsx';
import { Road } from './road.tsx';
import { Staff } from './staff.tsx';
import { Suppliers } from './suppliers.tsx';
import { Today } from './today.tsx';
import { Weighing } from './weighing.tsx';

/** Hiding a page here is only for tidiness. The API checks every request itself. */
export default function DashboardRoutes({ me }: { me: UserView }) {
  return (
    <Routes>
      <Route element={<Dashboard me={me} />}>
        <Route index element={<Today />} />
        <Route path="weighing" element={<Weighing />} />
        <Route path="road" element={<Road />} />
        <Route path="suppliers" element={<Suppliers />} />
        <Route path="collectors" element={<Collectors />} />
        <Route path="prices" element={<Prices />} />
        {me.role === 'ADMIN' && <Route path="staff" element={<Staff />} />}
        {me.role === 'ADMIN' && <Route path="factories" element={<Factories />} />}
        <Route path="*" element={<Navigate to="/" replace />} />
      </Route>
    </Routes>
  );
}
