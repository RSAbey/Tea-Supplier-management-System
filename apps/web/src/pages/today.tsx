import { useQuery } from '@tanstack/react-query';
import { colomboDay, formatKg, formatMoney } from '@tea/shared';
import type { DeliveryView, FactorySummary, Page } from '@tea/shared';
import { useState } from 'react';
import { Link } from 'react-router';
import { api } from '../lib/api.ts';
import { useDashboard } from '../lib/factory.ts';
import { CorrectionDialog } from '../ui/correction.tsx';
import type { Chosen } from './weighing.tsx';
import { Button, Card, Empty, ErrorNote, inputClass, Loading, Mismatch, PageTitle, StatusChip, Table } from '../ui/ui.tsx';

function Total({ label, value, note }: { label: string; value: string; note?: string | false }) {
  return (
    <Card>
      <p className="text-muted">{label}</p>
      <p className="text-2xl font-bold tabular-nums">{value}</p>
      {note && <p className="mt-1 font-semibold text-danger">{note}</p>}
    </Card>
  );
}

export function Today() {
  const { factory } = useDashboard();
  const [day, setDay] = useState(colomboDay());
  const [correcting, setCorrecting] = useState<DeliveryView | null>(null);
  const range = { factoryId: factory.id, from: day, to: day };
  const summary = useQuery({
    queryKey: ['deliveries', 'summary', range],
    queryFn: () => api.get<FactorySummary[]>('/deliveries/summary', range),
    refetchInterval: 15_000,
  });
  const deliveries = useQuery({
    queryKey: ['deliveries', range],
    queryFn: () => api.get<Page<DeliveryView>>('/deliveries', { ...range, limit: 100 }),
    refetchInterval: 15_000,
  });
  const totals = summary.data?.[0];
  return (
    <>
      <PageTitle title={day === colomboDay() ? 'Today' : `Leaf received on ${day}`}>
        <label className="flex items-center gap-2">
          Date
          <input type="date" className={inputClass} value={day} max={colomboDay()} onChange={(e) => e.target.value && setDay(e.target.value)} />
        </label>
      </PageTitle>
      <ErrorNote error={summary.error ?? deliveries.error} />
      {totals && (
        <div className="mb-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <Total label="Confirmed leaf weight" value={formatKg(totals.netGrams)} />
          <Total label="Confirmed deliveries" value={`${totals.confirmed} of ${totals.deliveries}`} />
          <Total label="Weights that differ" value={String(totals.mismatches)} note={totals.mismatches > 0 && 'Check these'} />
          <Total label="Owed for this day" value={formatMoney(totals.amountCents)} note={totals.pricePending > 0 && `${totals.pricePending} waiting for a price`} />
        </div>
      )}
      {deliveries.isPending && <Loading />}
      {deliveries.data?.items.length === 0 && <Empty>No leaf recorded for this day.</Empty>}
      {!!deliveries.data?.items.length && (
        <Table head={['Supplier', 'Status', 'Leaf weight', 'Amount', 'Action']}>
          {deliveries.data.items.map((d) => (
            <tr key={d.id}>
              <td>
                <span className="font-semibold">{d.supplierName}</span>
                <span className="block text-sm text-muted">{d.supplierMemberNo}</span>
              </td>
              <td>
                <div className="flex flex-wrap gap-2">
                  <StatusChip status={d.status} />
                  {d.reconciliation?.status === 'MISMATCH' && <Mismatch />}
                </div>
              </td>
              <td className="tabular-nums">{d.weights ? formatKg(d.weights.netGrams) : '—'}</td>
              <td className="tabular-nums">
                {d.amountCents !== null ? formatMoney(d.amountCents) : d.status === 'CONFIRMED' ? 'Price pending' : '—'}
              </td>
              <td>
                {d.status === 'CONFIRMED' ? (
                  <Button tone="plain" onClick={() => setCorrecting(d)}>
                    Correct
                  </Button>
                ) : (
                  <Link className="font-semibold text-primary underline" to="/weighing" state={{ id: d.supplierId, name: d.supplierName, memberNo: d.supplierMemberNo, day: d.businessDate } satisfies Chosen}>
                    {d.status === 'WEIGHED' ? 'Check and confirm' : 'Weigh'}
                  </Link>
                )}
              </td>
            </tr>
          ))}
        </Table>
      )}
      {deliveries.data?.nextCursor && <p className="mt-3 text-muted">Showing the latest 100 deliveries. The totals above include all of them.</p>}
      {correcting && <CorrectionDialog delivery={correcting} onClose={() => setCorrecting(null)} />}
    </>
  );
}
