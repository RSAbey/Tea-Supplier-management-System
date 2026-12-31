import type { FactoryView, UserView } from '@tea/shared';
import { useOutletContext } from 'react-router';

export interface DashboardContext {
  me: UserView;
  factory: FactoryView;
}
/** The factory chosen in the header. Every dashboard page works on one factory. */
export const useDashboard = () => useOutletContext<DashboardContext>();
