import { useMutation, useQueryClient } from '@tanstack/react-query';
import { formatKg, parseKg, type CollectorView } from '@tea/shared';
import { ArrowDown, ArrowUp, X } from 'lucide-react';
import { useState } from 'react';
import { api } from '../lib/api.ts';
import { useDashboard } from '../lib/factory.ts';
import { usePeople } from '../lib/people.ts';
import { MapPicker, type MapPoint } from '../ui/map.tsx';
import { emptyPerson, PersonActions, PersonFields } from '../ui/people.tsx';
import { Button, Dialog, Done, Empty, ErrorNote, Field, fieldErrors, inputClass, Loading, PageTitle, Table } from '../ui/ui.tsx';

export function Collectors() {
  const { factory } = useDashboard();
  const [adding, setAdding] = useState(false);
  const [added, setAdded] = useState<CollectorView | null>(null);
  const collectors = usePeople<CollectorView>('collectors', factory.id);
  return (
    <>
      <PageTitle title="Collectors and routes">
        <Button onClick={() => setAdding(true)}>Register collector</Button>
      </PageTitle>
      <div className="mb-4 flex flex-col gap-4">
        {added && (
          <Done>
            {added.name} is registered as {added.memberNo}. Their NIC is the first password.
          </Done>
        )}
        <ErrorNote error={collectors.error} />
      </div>
      {collectors.isPending && <Loading />}
      {collectors.items?.length === 0 && <Empty>No collectors yet.</Empty>}
      {!!collectors.items?.length && (
        <Table head={['Collector', 'Vehicle', 'Route', 'Bank account', 'Action']}>
          {collectors.items.map((c) => (
            <tr key={c.id}>
              <td>
                <span className="font-semibold">{c.name}</span>
                <span className="block text-sm text-muted">
                  {c.memberNo} · {c.mobile}
                </span>
              </td>
              <td>
                {c.vehicle.number}
                <span className="block text-sm text-muted">Carries {formatKg(c.vehicle.capacityGrams)}</span>
              </td>
              <td className="max-w-xs">{c.route.map((stop) => stop.name).join(', ')}</td>
              <td>
                {c.bank.bankName}
                <span className="block text-sm text-muted">{c.bank.accountNumber}</span>
              </td>
              <td>
                <PersonActions person={c} listKey="collectors" />
              </td>
            </tr>
          ))}
        </Table>
      )}
      {adding && (
        <CollectorDialog
          onClose={() => setAdding(false)}
          onSaved={(collector) => {
            setAdded(collector);
            setAdding(false);
          }}
        />
      )}
    </>
  );
}

function CollectorDialog(props: { onClose: () => void; onSaved: (collector: CollectorView) => void }) {
  const { factory } = useDashboard();
  const client = useQueryClient();
  const [person, setPerson] = useState(emptyPerson);
  const [vehicle, setVehicle] = useState({ number: '', capacity: '' });
  const [bank, setBank] = useState({ bankName: '', branch: '', accountName: '', accountNumber: '' });
  const [route, setRoute] = useState<MapPoint[]>([]);
  const capacityGrams = parseKg(vehicle.capacity);
  const save = useMutation({
    mutationFn: () =>
      api.post<CollectorView>('/collectors', {
        ...person,
        factoryId: factory.id,
        vehicle: { number: vehicle.number, capacityGrams },
        bank,
        route,
      }),
    onSuccess: async (saved) => {
      await client.invalidateQueries({ queryKey: ['collectors'] });
      props.onSaved(saved);
    },
  });
  const errors = fieldErrors(save.error);
  const bankField = (key: keyof typeof bank, label: string) => (
    <Field label={label} required error={errors[`bank.${key}`]} value={bank[key]} onChange={(e) => setBank({ ...bank, [key]: e.target.value })} />
  );
  const move = (from: number, to: number) =>
    setRoute((stops) => {
      const next = [...stops];
      next.splice(to, 0, ...next.splice(from, 1));
      return next;
    });
  const small = 'inline-flex size-11 shrink-0 items-center justify-center rounded-lg border border-line disabled:opacity-40';
  return (
    <Dialog title="Register a collector" onClose={props.onClose}>
      <form
        className="flex flex-col gap-5"
        onSubmit={(event) => {
          event.preventDefault();
          save.mutate();
        }}
      >
        <PersonFields value={person} onChange={setPerson} errors={errors} />
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Vehicle number" required error={errors['vehicle.number']} value={vehicle.number} onChange={(e) => setVehicle({ ...vehicle, number: e.target.value })} />
          <Field label="Vehicle can carry (kg)" inputMode="decimal" required error={errors['vehicle.capacityGrams']} value={vehicle.capacity} onChange={(e) => setVehicle({ ...vehicle, capacity: e.target.value })} />
          {bankField('bankName', 'Bank')}
          {bankField('branch', 'Branch')}
          {bankField('accountName', 'Account name')}
          {bankField('accountNumber', 'Account number')}
        </div>
        <div>
          <p className="mb-1 font-medium">Route</p>
          <p className="mb-2 text-sm text-muted">Click the map at each stop, in order. Then name the stops. Finish at the factory.</p>
          <MapPicker route centre={factory.location} points={route} onPick={(location) => setRoute([...route, { name: '', location }])} />
          <Button tone="plain" className="mt-2" onClick={() => setRoute([...route, { name: factory.name, location: factory.location }])}>
            Add the factory as the last stop
          </Button>
          <ol className="mt-3 flex flex-col gap-2">
            {route.map((stop, index) => (
              <li key={index} className="flex items-center gap-2">
                <span className="w-6 text-right font-semibold">{index + 1}.</span>
                <input
                  aria-label={`Name of stop ${index + 1}`}
                  required
                  className={inputClass}
                  value={stop.name}
                  onChange={(e) => setRoute(route.map((s, i) => (i === index ? { ...s, name: e.target.value } : s)))}
                />
                <button type="button" className={small} aria-label={`Move stop ${index + 1} up`} disabled={index === 0} onClick={() => move(index, index - 1)}>
                  <ArrowUp aria-hidden className="size-5" />
                </button>
                <button type="button" className={small} aria-label={`Move stop ${index + 1} down`} disabled={index === route.length - 1} onClick={() => move(index, index + 1)}>
                  <ArrowDown aria-hidden className="size-5" />
                </button>
                <button type="button" className={small} aria-label={`Remove stop ${index + 1}`} onClick={() => setRoute(route.filter((_, i) => i !== index))}>
                  <X aria-hidden className="size-5" />
                </button>
              </li>
            ))}
          </ol>
        </div>
        <ErrorNote error={save.error} />
        <div className="flex justify-end gap-3">
          <Button tone="plain" onClick={props.onClose}>
            Cancel
          </Button>
          <Button type="submit" disabled={route.length < 2 || !capacityGrams || save.isPending}>
            Register collector
          </Button>
        </div>
      </form>
    </Dialog>
  );
}
