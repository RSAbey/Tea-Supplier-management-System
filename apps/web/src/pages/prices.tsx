import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { colomboDay, formatMoney, rupeesToCents, type PriceStatus, type PriceView } from '@tea/shared';
import { useState } from 'react';
import { api } from '../lib/api.ts';
import { useDashboard } from '../lib/factory.ts';
import { Button, Card, Done, Empty, ErrorNote, Field, fieldErrors, Loading, PageTitle, Table } from '../ui/ui.tsx';

const LABEL: Record<PriceStatus, string> = { PROPOSED: 'Waiting for an admin', APPROVED: 'Approved', REJECTED: 'Rejected' };

export function Prices() {
  const { me, factory } = useDashboard();
  const client = useQueryClient();
  const refresh = () => Promise.all([client.invalidateQueries({ queryKey: ['prices'] }), client.invalidateQueries({ queryKey: ['deliveries'] })]);
  const [rupees, setRupees] = useState('');
  const [validFrom, setValidFrom] = useState(colomboDay());
  const [season, setSeason] = useState('');
  const prices = useQuery({ queryKey: ['prices', factory.id], queryFn: () => api.get<PriceView[]>('/prices', { factoryId: factory.id }) });
  const valid = /^\d{1,4}(\.\d{1,2})?$/.test(rupees.trim());
  const propose = useMutation({
    mutationFn: () => api.post('/prices', { factoryId: factory.id, centsPerKg: rupeesToCents(Number(rupees)), validFrom, season }),
    onSuccess: async () => {
      setRupees('');
      await refresh();
    },
  });
  const decide = useMutation({
    mutationFn: ({ id, decision }: { id: string; decision: 'approve' | 'reject' }) => api.post<{ priced?: number }>(`/prices/${id}/${decision}`),
    onSuccess: refresh,
  });
  const errors = fieldErrors(propose.error);
  return (
    <>
      <PageTitle title="Leaf prices" />
      <Card className="mb-6">
        <h2 className="mb-1 text-lg font-bold">Propose a price</h2>
        <p className="mb-4 text-muted">Suppliers see it after an admin approves it.</p>
        <form
          className="flex flex-col gap-4"
          onSubmit={(event) => {
            event.preventDefault();
            propose.mutate();
          }}
        >
          <div className="grid gap-4 sm:grid-cols-3">
            <Field label="Price for 1 kg (Rs)" inputMode="decimal" required error={errors['centsPerKg']} value={rupees} onChange={(e) => setRupees(e.target.value)} />
            <Field label="Starts on" type="date" required value={validFrom} onChange={(e) => setValidFrom(e.target.value)} />
            <Field label="Season (optional)" value={season} onChange={(e) => setSeason(e.target.value)} />
          </div>
          <ErrorNote error={propose.error} />
          <div>
            <Button type="submit" disabled={!valid || propose.isPending}>
              Propose price
            </Button>
          </div>
        </form>
      </Card>
      <div className="mb-4 flex flex-col gap-3">
        <ErrorNote error={prices.error ?? decide.error} />
        {!!decide.data?.priced && <Done>Price approved. {decide.data.priced} waiting deliveries now have an amount.</Done>}
      </div>
      {prices.isPending && <Loading />}
      {prices.data?.length === 0 && <Empty>No prices yet. Confirmed leaf waits for a price before money is added.</Empty>}
      {!!prices.data?.length && (
        <Table head={['Starts on', 'Price for 1 kg', 'Season', 'Status', 'Action']}>
          {prices.data.map((price) => (
            <tr key={price.id}>
              <td className="tabular-nums">{price.validFrom}</td>
              <td className="font-semibold tabular-nums">{formatMoney(price.centsPerKg)}</td>
              <td>{price.season || '—'}</td>
              <td>{LABEL[price.status]}</td>
              <td>
                {price.status === 'PROPOSED' && me.role === 'ADMIN' && (
                  <div className="flex gap-2">
                    <Button disabled={decide.isPending} onClick={() => decide.mutate({ id: price.id, decision: 'approve' })}>
                      Approve
                    </Button>
                    <Button tone="plain" disabled={decide.isPending} onClick={() => decide.mutate({ id: price.id, decision: 'reject' })}>
                      Reject
                    </Button>
                  </div>
                )}
              </td>
            </tr>
          ))}
        </Table>
      )}
    </>
  );
}
