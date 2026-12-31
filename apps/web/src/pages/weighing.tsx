import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { colomboDay, colomboDaysAgo, formatKg } from '@tea/shared';
import type { DeliveryView, Page, SupplierView } from '@tea/shared';
import { useState } from 'react';
import { useLocation, useNavigate } from 'react-router';
import { api } from '../lib/api.ts';
import { useDashboard } from '../lib/factory.ts';
import { Breakdown } from '../ui/breakdown.tsx';
import { Button, Card, Done, Empty, ErrorNote, Field, inputClass, Loading, Mismatch, PageTitle, StatusChip } from '../ui/ui.tsx';
import { emptyWeight, parseWeight, WeightFields } from '../ui/weight-fields.tsx';

export interface Chosen {
  id: string;
  name: string;
  memberNo: string;
  day: string;
}

export function Weighing() {
  const { factory } = useDashboard();
  const navigate = useNavigate();
  const [search, setSearch] = useState('');
  const waiting = useQuery({
    queryKey: ['deliveries', 'waiting', factory.id],
    queryFn: () => api.get<Page<DeliveryView>>('/deliveries', { factoryId: factory.id, status: 'OPEN', from: colomboDaysAgo(1), limit: 100 }),
    refetchInterval: 10_000,
    select: (page) => page.items,
  });
  const found = useQuery({
    queryKey: ['suppliers', factory.id, search],
    queryFn: () => api.get<Page<SupplierView>>('/suppliers', { factoryId: factory.id, q: search, limit: 8 }),
    enabled: search.trim().length >= 2,
  });

  // Kept with the browser's history entry, so it survives a reload but stays out of the address.
  const chosen = useLocation().state as Chosen | null;
  const choose = (next: Chosen | null) => {
    setSearch('');
    void navigate('/weighing', { state: next, replace: true });
  };

  return (
    <>
      <PageTitle title="Weighing" />
      <div className="grid gap-6 lg:grid-cols-[20rem_1fr]">
        <div className="flex flex-col gap-4">
          <form
            role="search"
            onSubmit={(event) => {
              event.preventDefault();
              const first = found.data?.items[0];
              if (first) choose({ id: first.id, name: first.name, memberNo: first.memberNo!, day: colomboDay() });
            }}
          >
            <Field label="Find a supplier" hint="Type a name or member number, then press Enter" type="search" value={search} onChange={(e) => setSearch(e.target.value)} />
          </form>
          <ErrorNote error={waiting.error ?? found.error} />
          {search.trim().length >= 2 ? (
            <List
              empty="No supplier found."
              items={found.data?.items.map((s) => ({ id: s.id, name: s.name, memberNo: s.memberNo!, day: colomboDay() }))}
              onChoose={choose}
            />
          ) : (
            <>
              <h2 className="font-bold">Waiting ({waiting.data?.length ?? 0}{waiting.data?.length === 100 && '+'})</h2>
              <List
                empty="Nothing is waiting."
                current={chosen}
                items={waiting.data?.map((d) => ({ id: d.supplierId, name: d.supplierName, memberNo: d.supplierMemberNo, day: d.businessDate, delivery: d }))}
                onChoose={choose}
              />
            </>
          )}
        </div>
        {chosen ? (
          <Station key={`${chosen.id}${chosen.day}`} chosen={chosen} onNext={() => choose(null)} />
        ) : (
          <Empty>Choose a supplier to start weighing.</Empty>
        )}
      </div>
    </>
  );
}

function List(props: {
  items: (Chosen & { delivery?: DeliveryView })[] | undefined;
  empty: string;
  current?: Chosen | null;
  onChoose: (item: Chosen) => void;
}) {
  if (props.items?.length === 0) return <p className="text-muted">{props.empty}</p>;
  return (
    <ul className="flex flex-col gap-2">
      {props.items?.map(({ delivery, ...item }) => (
        <li key={item.id + item.day}>
          <button
            type="button"
            aria-current={(props.current?.id === item.id && props.current.day === item.day) || undefined}
            onClick={() => props.onChoose(item)}
            className="w-full rounded-lg border border-line bg-surface p-3 text-left hover:bg-tint aria-[current=true]:border-primary aria-[current=true]:bg-tint"
          >
            <span className="block font-semibold">{item.name}</span>
            <span className="mb-1 block text-sm text-muted">
              {item.memberNo}
              {item.day !== colomboDay() && ` · ${item.day}`}
            </span>
            {delivery && (delivery.reconciliation?.status === 'MISMATCH' ? <Mismatch /> : <StatusChip status={delivery.status} />)}
          </button>
        </li>
      ))}
    </ul>
  );
}

function Station({ chosen, onNext }: { chosen: Chosen; onNext: () => void }) {
  const client = useQueryClient();
  const current = useQuery({
    queryKey: ['deliveries', 'station', chosen.id, chosen.day],
    queryFn: () => api.get<Page<DeliveryView>>('/deliveries', { supplierId: chosen.id, status: 'OPEN', from: chosen.day, to: chosen.day }),
    refetchInterval: 10_000,
  });
  const refresh = () => client.invalidateQueries({ queryKey: ['deliveries'] });
  const [text, setText] = useState(emptyWeight);
  const [again, setAgain] = useState(false);
  const weight = parseWeight(text);
  const weigh = useMutation({
    mutationFn: () => api.post<DeliveryView>('/deliveries/weigh', { supplierId: chosen.id, businessDate: chosen.day, ...weight }),
    onSuccess: async () => {
      setAgain(false);
      await refresh();
    },
  });
  const [confirmed, setConfirmed] = useState<DeliveryView | null>(null);

  if (confirmed) {
    return (
      <Card>
        <Done>Confirmed. {chosen.name} can now see this.</Done>
        <div className="my-4">
          <Breakdown delivery={confirmed} />
        </div>
        <Button large autoFocus onClick={onNext}>
          Next supplier
        </Button>
      </Card>
    );
  }
  if (current.isPending) return <Loading />;
  const open = current.data?.items[0];
  const weighed = open?.status === 'WEIGHED' ? open : null;
  return (
    <Card>
      <h2 className="text-xl font-bold">{chosen.name}</h2>
      <p className="mb-4 text-muted">
        {chosen.memberNo} · Leaf of {chosen.day}
      </p>
      {weighed && !again ? (
        <Comparison key={weighed.revision} delivery={weighed} onWeighAgain={() => setAgain(true)} onConfirmed={(d) => {
            setConfirmed(d);
            void refresh();
          }} onStale={refresh} />
      ) : (
        <form
          className="flex flex-col gap-5"
          onSubmit={(event) => {
            event.preventDefault();
            if (weight) weigh.mutate();
          }}
        >
          <WeightFields autoFocus value={text} onChange={setText} />
          <ErrorNote error={weigh.error} />
          <Button type="submit" large disabled={!weight || weigh.isPending}>
            Save weight and compare
          </Button>
        </form>
      )}
    </Card>
  );
}

const MESSAGE = {
  MATCHED: 'All weights are the same.',
  WITHIN_TOLERANCE: 'The weights are close. The average is proposed.',
  SINGLE_READING: 'Only the factory has weighed this leaf, so there is nothing to compare.',
  MISMATCH: 'The weights differ too much. Weigh again, or choose one and say why.',
};

function Comparison(props: {
  delivery: DeliveryView;
  onWeighAgain: () => void;
  onConfirmed: (delivery: DeliveryView) => void;
  onStale: () => Promise<void>;
}) {
  const { delivery } = props;
  const { status, differenceGrams, toleranceGrams, proposedGrams } = delivery.reconciliation!;
  const mismatch = status === 'MISMATCH';
  const [agreed, setAgreed] = useState<number | null>(proposedGrams);
  const [reason, setReason] = useState('');
  const needsReason = agreed !== proposedGrams;
  const confirm = useMutation({
    mutationFn: () =>
      api.post<DeliveryView>(`/deliveries/${delivery.id}/confirm`, {
        revision: delivery.revision,
        ...(needsReason && { agreedGrossGrams: agreed, reason }),
      }),
    onSuccess: props.onConfirmed,
    onError: () => void props.onStale(),
  });
  const readings = [
    { label: 'Supplier', reading: delivery.supplierReading },
    { label: 'Collector', reading: delivery.collectorReading },
    { label: 'Factory', reading: delivery.factoryReading },
  ];
  return (
    <form
      className="flex flex-col gap-5"
      onSubmit={(event) => {
        event.preventDefault();
        confirm.mutate();
      }}
    >
      <div
        role={mismatch ? 'alert' : 'status'}
        className={`rounded-lg border p-3 font-medium ${mismatch ? 'border-danger bg-danger/5 text-danger' : 'border-primary bg-tint text-primary'}`}
      >
        {MESSAGE[status]}
        {differenceGrams > 0 && ` Difference ${formatKg(differenceGrams)}, limit ${formatKg(toleranceGrams)}.`}
      </div>
      <fieldset>
        <legend className="mb-2 font-medium">Full weight to use</legend>
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          {proposedGrams !== null && (
            <Choice label={status === 'WITHIN_TOLERANCE' ? 'Average' : 'Proposed'} grams={proposedGrams} checked={agreed === proposedGrams} onChoose={setAgreed} />
          )}
          {readings.map(({ label, reading }) =>
            reading && (proposedGrams === null || status === 'WITHIN_TOLERANCE') ? (
              <Choice key={label} label={label} grams={reading.grossGrams} checked={agreed === reading.grossGrams} onChoose={setAgreed} />
            ) : (
              <div key={label} className="rounded-lg border border-line p-3">
                <span className="block text-sm text-muted">{label}</span>
                <span className="font-semibold tabular-nums">{reading ? formatKg(reading.grossGrams) : 'Not entered'}</span>
              </div>
            ),
          )}
        </div>
      </fieldset>
      {needsReason && agreed !== null && (
        <div>
          <label htmlFor="reason" className="mb-1 block font-medium">
            Why this weight?
          </label>
          <input id="reason" required minLength={3} className={inputClass} value={reason} onChange={(e) => setReason(e.target.value)} />
        </div>
      )}
      <ErrorNote error={confirm.error} />
      <Button type="submit" large autoFocus={!mismatch} disabled={agreed === null || confirm.isPending}>
        {agreed === null ? 'Choose a weight' : `OK, use ${formatKg(agreed)}`}
      </Button>
      <Button tone="plain" onClick={props.onWeighAgain}>
        Weigh again
      </Button>
    </form>
  );
}

function Choice(props: { label: string; grams: number; checked: boolean; onChoose: (grams: number) => void }) {
  return (
    <label className="cursor-pointer rounded-lg border border-line p-3 has-checked:border-2 has-checked:border-primary has-checked:bg-tint">
      <span className="flex items-center gap-2 text-sm text-muted">
        <input type="radio" name="agreed" className="size-4 accent-primary" checked={props.checked} onChange={() => props.onChoose(props.grams)} />
        {props.label}
      </span>
      <span className="text-lg font-bold tabular-nums">{formatKg(props.grams)}</span>
    </label>
  );
}
