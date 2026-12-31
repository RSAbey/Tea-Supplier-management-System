import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { colomboTime } from '@tea/shared';
import type { CollectorView, PickupStatus, PickupView, TodayOnTheRoad } from '@tea/shared';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { api } from '../lib/api.ts';
import { useDashboard } from '../lib/factory.ts';
import { usePeople } from '../lib/people.ts';
import LiveMap, { type Marker } from '../ui/map.tsx';
import { Button, Card, Dialog, Empty, ErrorNote, Loading, PageTitle, SelectField, Table } from '../ui/ui.tsx';

const STOP: Record<PickupStatus, string> = {
  REQUESTED: 'Waiting for the trip',
  ON_THE_WAY: 'Collector is coming',
  COLLECTED: 'Collected',
  MISSED: 'Not collected',
  CANCELLED: 'Cancelled',
};

export function Road() {
  const { t } = useTranslation();
  const { factory } = useDashboard();
  const [moving, setMoving] = useState<PickupView | null>(null);
  const today = useQuery({
    queryKey: ['road', factory.id],
    queryFn: () => api.get<TodayOnTheRoad>('/trips/today', { factoryId: factory.id }),
    refetchInterval: 10_000,
  });
  const collectors = usePeople<CollectorView>('collectors', factory.id);
  const nameOf = (id: string) => collectors.items?.find((c) => c.id === id)?.name ?? '…';
  if (today.isPending) return <Loading />;
  const { trips = [], waiting = [], problems = [] } = today.data ?? {};

  const pin = (p: PickupView): Marker => ({
    id: p.id,
    kind: p.status === 'REQUESTED' || p.status === 'ON_THE_WAY' ? 'stop' : 'done',
    name: p.supplierName,
    location: p.location,
  });
  const markers: Marker[] = [
    ...waiting.map(pin),
    ...trips.flatMap((trip) => trip.stops.map(pin)),
    ...trips.flatMap((trip) => (trip.position ? [{ id: trip.id, kind: 'collector' as const, name: trip.collectorName, location: trip.position }] : [])),
  ];
  const stops = (rows: PickupView[]) => (
    <Table head={['Supplier', 'Collector', 'Empty sacks', 'Status', 'Action']}>
      {rows.map((p) => (
        <tr key={p.id}>
          <td>
            <span className="font-semibold">{p.supplierName}</span>
            <span className="block text-sm text-muted">{p.supplierMobile}</span>
          </td>
          <td>{nameOf(p.collectorId)}</td>
          <td>
            {p.sacksRequested}
            {p.sacksLoaded !== null && p.sacksLoaded < p.sacksRequested && ' (not loaded)'}
          </td>
          <td>
            {STOP[p.status]}
            {p.missedReason && `: ${t(`missedReason.${p.missedReason}`)}`}
          </td>
          <td>
            {(p.status === 'REQUESTED' || p.status === 'ON_THE_WAY') && (
              <Button tone="plain" onClick={() => setMoving(p)}>
                Change collector
              </Button>
            )}
          </td>
        </tr>
      ))}
    </Table>
  );
  return (
    <>
      <PageTitle title="On the road" />
      <ErrorNote error={today.error} />
      <div className="flex flex-col gap-6">
        {problems.length > 0 && (
          <Card className="border-danger">
            <h2 className="mb-2 text-lg font-bold text-danger">Problems reported today</h2>
            <ul className="flex flex-col gap-1">
              {problems.map((p) => (
                <li key={p.id}>
                  <span className="mr-2 text-muted tabular-nums">{colomboTime(p.at)}</span>
                  <strong>{p.collectorName}</strong>: {t(`problem.${p.type}`)}
                  {p.note && `. ${p.note}`}
                </li>
              ))}
            </ul>
          </Card>
        )}
        <LiveMap centre={factory.location} markers={markers} />
        {trips.map((trip) => (
          <section key={trip.id}>
            <h2 className="mb-2 text-lg font-bold">
              {trip.collectorName}, {trip.vehicleNumber}
            </h2>
            <p className="mb-3 text-muted">
              Started at {colomboTime(trip.startedAt)}. {trip.position ? `Last seen at ${colomboTime(trip.position.recordedAt)}.` : 'No position received yet.'}
            </p>
            {trip.stops.length > 0 ? stops(trip.stops) : <Empty>No stops were asked for on this trip.</Empty>}
          </section>
        ))}
        <section>
          <h2 className="mb-2 text-lg font-bold">Waiting for a trip to start</h2>
          {waiting.length > 0 ? stops(waiting) : <Empty>No suppliers are waiting.</Empty>}
        </section>
      </div>
      {moving && <MoveDialog pickup={moving} collectors={collectors.items ?? []} onClose={() => setMoving(null)} />}
    </>
  );
}

function MoveDialog({ pickup, collectors, onClose }: { pickup: PickupView; collectors: CollectorView[]; onClose: () => void }) {
  const client = useQueryClient();
  const [collectorId, setCollectorId] = useState('');
  const move = useMutation({
    mutationFn: () => api.post(`/pickups/${pickup.id}/assign`, { collectorId }),
    onSuccess: async () => {
      await client.invalidateQueries({ queryKey: ['road'] });
      onClose();
    },
  });
  return (
    <Dialog title={`Who should collect from ${pickup.supplierName}?`} onClose={onClose}>
      <p className="mb-4 text-muted">Only for this pickup. The usual collector does not change.</p>
      <SelectField label="Collector" value={collectorId} onChange={setCollectorId}>
        <option value="">Choose…</option>
        {collectors
          .filter((c) => c.active && c.id !== pickup.collectorId)
          .map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}, {c.vehicle.number}
            </option>
          ))}
      </SelectField>
      <div className="mt-4">
        <ErrorNote error={move.error} />
      </div>
      <div className="mt-4 flex justify-end gap-3">
        <Button tone="plain" onClick={onClose}>
          Cancel
        </Button>
        <Button disabled={!collectorId || move.isPending} onClick={() => move.mutate()}>
          Change collector
        </Button>
      </div>
    </Dialog>
  );
}
