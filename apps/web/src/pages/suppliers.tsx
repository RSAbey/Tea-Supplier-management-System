import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { formatKg } from '@tea/shared';
import type { CollectorSuggestion, CollectorView, GeoPoint, SupplierView } from '@tea/shared';
import { useState } from 'react';
import { api } from '../lib/api.ts';
import { useDashboard } from '../lib/factory.ts';
import { usePeople } from '../lib/people.ts';
import { MapPicker } from '../ui/map.tsx';
import { emptyPerson, PersonActions, PersonFields } from '../ui/people.tsx';
import { Button, Done, Empty, ErrorNote, Field, fieldErrors, Loading, PageTitle, Table, Dialog } from '../ui/ui.tsx';

export function Suppliers() {
  const { factory } = useDashboard();
  const [q, setQ] = useState('');
  const [editing, setEditing] = useState<SupplierView | 'new' | null>(null);
  const [added, setAdded] = useState<SupplierView | null>(null);
  const suppliers = usePeople<SupplierView>('suppliers', factory.id, q);
  const collectors = usePeople<CollectorView>('collectors', factory.id);
  const collectorName = (id: string | null) => collectors.items?.find((c) => c.id === id)?.name ?? (id ? '…' : 'None');
  return (
    <>
      <PageTitle title="Suppliers">
        <Button onClick={() => setEditing('new')}>Register supplier</Button>
      </PageTitle>
      <div className="mb-4 flex flex-col gap-4">
        {added && (
          <Done>
            {added.name} is registered as {added.memberNo}. They sign in with their mobile or member number, and their NIC as the first password.
          </Done>
        )}
        <Field label="Search by name or member number" type="search" value={q} onChange={(e) => setQ(e.target.value)} />
        <ErrorNote error={suppliers.error} />
      </div>
      {suppliers.isPending && <Loading />}
      {suppliers.items?.length === 0 && <Empty>{q ? 'No supplier found.' : 'No suppliers yet.'}</Empty>}
      {!!suppliers.items?.length && (
        <Table head={['Supplier', 'Mobile', 'Collector', 'Account', 'Action']}>
          {suppliers.items.map((s) => (
            <tr key={s.id}>
              <td>
                <span className="font-semibold">{s.name}</span>
                <span className="block text-sm text-muted">{s.memberNo}</span>
              </td>
              <td className="tabular-nums">{s.mobile}</td>
              <td>{collectorName(s.collectorId)}</td>
              <td>{!s.active ? 'Off' : s.mustChangePassword ? 'Has not signed in' : 'Active'}</td>
              <td>
                <div className="flex flex-wrap gap-2">
                  <Button tone="plain" onClick={() => setEditing(s)}>
                    Place and collector
                  </Button>
                  <PersonActions person={s} listKey="suppliers" />
                </div>
              </td>
            </tr>
          ))}
        </Table>
      )}
      {suppliers.hasNextPage && (
        <Button tone="plain" className="mt-4" onClick={() => void suppliers.fetchNextPage()}>
          Show more
        </Button>
      )}
      {editing && (
        <SupplierDialog
          supplier={editing === 'new' ? null : editing}
          onClose={() => setEditing(null)}
          onSaved={(supplier) => {
            setAdded(editing === 'new' ? supplier : null);
            setEditing(null);
          }}
        />
      )}
    </>
  );
}

function SupplierDialog(props: { supplier: SupplierView | null; onClose: () => void; onSaved: (supplier: SupplierView) => void }) {
  const { factory } = useDashboard();
  const client = useQueryClient();
  const { supplier } = props;
  const [person, setPerson] = useState(emptyPerson);
  const [location, setLocation] = useState<GeoPoint | null>(supplier?.location ?? null);
  const [collectorId, setCollectorId] = useState<string | null>(supplier?.collectorId ?? null);
  const suggestions = useQuery({
    queryKey: ['suggestions', factory.id, location],
    queryFn: () => api.get<CollectorSuggestion[]>('/collectors/suggestions', { factoryId: factory.id, ...location }),
    enabled: location !== null,
  });
  const save = useMutation({
    mutationFn: () =>
      supplier
        ? api.patch<SupplierView>(`/suppliers/${supplier.id}`, { location, collectorId })
        : api.post<SupplierView>('/suppliers', { ...person, factoryId: factory.id, location, collectorId }),
    onSuccess: async (saved) => {
      await client.invalidateQueries({ queryKey: ['suppliers'] });
      props.onSaved(saved);
    },
  });
  const option = (id: string | null, title: string, detail: string) => (
    <label key={id} className="flex cursor-pointer items-start gap-3 rounded-lg border border-line p-3 has-checked:border-primary has-checked:bg-tint">
      <input type="radio" name="collector" className="mt-1 size-4 accent-primary" checked={collectorId === id} onChange={() => setCollectorId(id)} />
      <span>
        <span className="block font-semibold">{title}</span>
        <span className="text-sm text-muted">{detail}</span>
      </span>
    </label>
  );
  const listed = suggestions.data?.some((s) => s.id === collectorId);
  return (
    <Dialog title={supplier ? `Place and collector for ${supplier.name}` : 'Register a supplier'} onClose={props.onClose}>
      <form
        className="flex flex-col gap-5"
        onSubmit={(event) => {
          event.preventDefault();
          save.mutate();
        }}
      >
        {!supplier && <PersonFields value={person} onChange={setPerson} errors={fieldErrors(save.error)} />}
        <div>
          <p className="mb-1 font-medium">Pickup place</p>
          <p className="mb-2 text-sm text-muted">Click the map where the leaf is collected.</p>
          <MapPicker centre={location ?? factory.location} points={location ? [{ name: 'Pickup', location }] : []} onPick={setLocation} />
        </div>
        {location && (
          <fieldset className="flex flex-col gap-2">
            <legend className="mb-2 font-medium">Collector</legend>
            <ErrorNote error={suggestions.error} />
            {suggestions.data?.map((s) =>
              option(
                s.id,
                `${s.name}, ${s.vehicleNumber}`,
                `${(s.distanceMetres / 1000).toFixed(1)} km from the route. Usually carries ${formatKg(s.averageDailyGrams)} of ${formatKg(s.capacityGrams)} a day.`,
              ),
            )}
            {suggestions.data?.length === 0 && <p className="text-muted">No collector with room passes near this place.</p>}
            {collectorId && !listed && suggestions.data && option(collectorId, 'Keep the current collector', 'Not near this place, or has no room left.')}
            {option(null, 'No collector', 'The supplier brings the leaf to the factory.')}
          </fieldset>
        )}
        <ErrorNote error={save.error} />
        <div className="flex justify-end gap-3">
          <Button tone="plain" onClick={props.onClose}>
            Cancel
          </Button>
          <Button type="submit" disabled={!location || save.isPending}>
            {supplier ? 'Save' : 'Register supplier'}
          </Button>
        </div>
      </form>
    </Dialog>
  );
}
