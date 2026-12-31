import { useMutation } from '@tanstack/react-query';
import type { UserView } from '@tea/shared';
import { CalendarCheck, CircleDollarSign, Factory, Leaf, LogOut, MapPinned, Scale, Truck, UserCog, Users } from 'lucide-react';
import { useState } from 'react';
import { NavLink, Outlet } from 'react-router';
import { api } from '../lib/api.ts';
import { brand } from '../lib/brand.ts';
import type { DashboardContext } from '../lib/factory.ts';
import { useFactories, useSetMe } from '../lib/session.ts';
import { NoticeBell } from '../ui/notices.tsx';
import { ErrorNote, inputClass, Loading } from '../ui/ui.tsx';
import { FactoryForm } from './factories.tsx';

const MENU = [
  { to: '/', label: 'Today', icon: CalendarCheck },
  { to: '/weighing', label: 'Weighing', icon: Scale },
  { to: '/road', label: 'On the road', icon: MapPinned },
  { to: '/suppliers', label: 'Suppliers', icon: Users },
  { to: '/collectors', label: 'Collectors and routes', icon: Truck },
  { to: '/prices', label: 'Prices', icon: CircleDollarSign },
  { to: '/staff', label: 'Staff', icon: UserCog, admin: true },
  { to: '/factories', label: 'Factories', icon: Factory, admin: true },
];

export function Dashboard({ me }: { me: UserView }) {
  const setMe = useSetMe();
  const factories = useFactories();
  const [factoryId, setFactoryId] = useState<string | null>(null);
  const signOut = useMutation({ mutationFn: () => api.post('/auth/sign-out'), onSuccess: () => setMe(null) });
  if (factories.isPending) return <Loading />;
  const factory = factories.data?.find((f) => f.id === factoryId) ?? factories.data?.[0];

  return (
    <div className="min-h-screen md:grid md:grid-cols-[15.5rem_1fr]">
      <aside className="bg-primary text-on-primary md:sticky md:top-0 md:h-screen">
        <div className="flex items-center gap-2 p-4 text-lg font-bold">
          <Leaf aria-hidden className="size-6" />
          {brand.appName}
        </div>
        <nav aria-label="Main" className="flex overflow-x-auto md:flex-col md:px-2">
          {MENU.filter((item) => !item.admin || me.role === 'ADMIN').map(({ to, label, icon: Icon }) => (
            <NavLink
              key={to}
              to={to}
              end={to === '/'}
              className="flex min-h-11 items-center gap-3 rounded-lg px-3 font-medium whitespace-nowrap hover:bg-white/10 aria-[current=page]:bg-white/20 aria-[current=page]:font-bold"
            >
              <Icon aria-hidden className="size-5 shrink-0" />
              {label}
            </NavLink>
          ))}
        </nav>
      </aside>
      <div>
        <header className="flex flex-wrap items-center justify-between gap-3 border-b border-line bg-surface px-6 py-3">
          {factories.data && factories.data.length > 1 ? (
            <label className="flex items-center gap-2 font-medium">
              Factory
              <select className={`${inputClass} w-auto`} value={factory?.id} onChange={(e) => setFactoryId(e.target.value)}>
                {factories.data.map((f) => (
                  <option key={f.id} value={f.id}>
                    {f.name}
                  </option>
                ))}
              </select>
            </label>
          ) : (
            <strong>{factory?.name}</strong>
          )}
          <div className="flex items-center gap-4">
            <NoticeBell />
            <span>{me.name}</span>
            <button type="button" onClick={() => signOut.mutate()} className="inline-flex min-h-11 items-center gap-2 font-semibold text-primary">
              <LogOut aria-hidden className="size-5" />
              Sign out
            </button>
          </div>
        </header>
        <main className="mx-auto max-w-6xl p-6">
          <ErrorNote error={factories.error} />
          {factory ? (
            // The key resets every page's form and search when the factory changes.
            <Outlet key={factory.id} context={{ me, factory } satisfies DashboardContext} />
          ) : (
            me.role === 'ADMIN' && !factories.error && <FactoryForm title="Add your first factory" />
          )}
        </main>
      </div>
    </div>
  );
}
