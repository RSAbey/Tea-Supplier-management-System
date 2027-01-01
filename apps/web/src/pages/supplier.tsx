import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { formatKg, formatMoney } from '@tea/shared';
import type { AccountView, MyPickup, UserView } from '@tea/shared';
import { ArrowLeft, Leaf, Minus, Phone, Plus, Scale } from 'lucide-react';
import { lazy, Suspense, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { api } from '../lib/api.ts';
import { clock } from '../lib/time.ts';
import { whereAmI } from '../lib/tracking.ts';
import { Breakdown } from '../ui/breakdown.tsx';
import { Shell, useDeliveries, WeightForm } from '../ui/personal.tsx';
import { Button, Card, Done, ErrorNote, Loading, StatusChip } from '../ui/ui.tsx';

const LiveMap = lazy(() => import('../ui/map.tsx'));

export function SupplierHome({ me }: { me: UserView }) {
  const { t } = useTranslation();
  const [step, setStep] = useState<'home' | 'asking' | 'weighing' | 'saved'>('home');
  const price = useQuery({ queryKey: ['price'], queryFn: () => api.get<{ centsPerKg: number | null }>('/prices/today') });
  const account = useQuery({ queryKey: ['account'], queryFn: () => api.get<AccountView>('/me/account') });
  const mine = useQuery({ queryKey: ['pickup'], queryFn: () => api.get<MyPickup>('/me/pickup'), refetchInterval: 30_000 });
  const deliveries = useDeliveries();

  if (step === 'asking') {
    return (
      <Shell me={me}>
        <Card>
          <AskForm onDone={() => setStep('home')} />
        </Card>
      </Shell>
    );
  }
  if (step === 'weighing') {
    return (
      <Shell me={me}>
        <Card>
          <WeightForm onSaved={() => setStep('saved')} onCancel={() => setStep('home')} />
        </Card>
      </Shell>
    );
  }
  const status = mine.data?.pickup?.status;
  const waiting = status === 'REQUESTED' || status === 'ON_THE_WAY';
  // Before the leaf is collected the main button asks for a pickup. Afterwards it asks for the weight.
  const weighFirst = status === 'COLLECTED';
  const ask = (
    <Button large tone={weighFirst ? 'plain' : 'primary'} onClick={() => setStep('asking')}>
      <Leaf aria-hidden className="size-7 shrink-0" />
      {t('leavesReady')}
    </Button>
  );
  return (
    <Shell me={me}>
      {step === 'saved' && <Done>{t('saved')}</Done>}
      <ErrorNote error={price.error ?? account.error ?? mine.error ?? deliveries.error} />
      {mine.data?.pickup && <TodayCard mine={mine.data} />}
      {mine.data && !waiting && !weighFirst && ask}
      <Button large tone={weighFirst ? 'primary' : 'plain'} onClick={() => setStep('weighing')}>
        <Scale aria-hidden className="size-7 shrink-0" />
        {t('myWeight')}
      </Button>
      {weighFirst && ask}
      <Card>
        <p className="text-muted">{t('priceToday')}</p>
        <p className="text-3xl font-bold tabular-nums">
          {price.data && (price.data.centsPerKg === null ? t('noPriceYet') : formatMoney(price.data.centsPerKg))}
        </p>
        <p className="mt-4 text-muted">{t('moneyToReceive')}</p>
        <p className="text-3xl font-bold tabular-nums">{account.data && formatMoney(account.data.payableCents)}</p>
      </Card>
      <h2 className="mt-2 text-xl font-bold">{t('myLeaves')}</h2>
      {deliveries.isPending && <Loading />}
      {deliveries.data?.items.length === 0 && <p className="text-muted">{t('noLeaves')}</p>}
      {deliveries.data?.items.map((delivery) => (
        <Card key={delivery.id}>
          <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
            <span className="font-bold tabular-nums">{delivery.businessDate}</span>
            <StatusChip status={delivery.status} />
          </div>
          {delivery.weights ? (
            <Breakdown delivery={delivery} />
          ) : (
            delivery.supplierReading && (
              <p>
                {t('yourWeight')}: <strong>{formatKg(delivery.supplierReading.grossGrams)}</strong>
              </p>
            )
          )}
        </Card>
      ))}
    </Shell>
  );
}

const PICKUP_TEXT = {
  REQUESTED: 'pickupRequested',
  ON_THE_WAY: 'pickupOnTheWay',
  COLLECTED: 'pickupCollected',
  MISSED: 'pickupMissed',
  CANCELLED: 'cancelRequest',
} as const;

function TodayCard({ mine }: { mine: MyPickup }) {
  const { t } = useTranslation();
  const client = useQueryClient();
  const pickup = mine.pickup!;
  const collector = mine.collector!;
  const cancel = useMutation({
    mutationFn: () => api.post<MyPickup>('/me/pickup/cancel'),
    onSuccess: (next) => client.setQueryData(['pickup'], next),
    onError: () => client.invalidateQueries({ queryKey: ['pickup'] }),
  });
  return (
    <Card className="flex flex-col gap-4">
      <p className="text-xl font-bold">{t(PICKUP_TEXT[pickup.status], { name: collector.name })}</p>
      {pickup.missedReason && <p>{t(`missedReason.${pickup.missedReason}`)}</p>}
      {pickup.status === 'ON_THE_WAY' && (
        <div>
          <h2 className="mb-2 font-bold">{t('whereCollector')}</h2>
          {mine.position ? (
            <>
              <p className="mb-2 text-muted">
                {collector.vehicleNumber} · {t('seenAt', { time: clock(mine.position.recordedAt) })}
              </p>
              <Suspense fallback={<Loading />}>
                <LiveMap
                  centre={pickup.location}
                  markers={[
                    { id: 'me', kind: 'stop', name: t('yourPlace'), location: pickup.location },
                    { id: 'collector', kind: 'collector', name: collector.name, location: mine.position },
                  ]}
                />
              </Suspense>
            </>
          ) : (
            <p className="text-muted">{t('noPosition')}</p>
          )}
        </div>
      )}
      {(pickup.status === 'ON_THE_WAY' || pickup.status === 'REQUESTED') && (
        <a href={`tel:${collector.mobile}`} className="inline-flex min-h-14 items-center justify-center gap-2 rounded-lg border border-primary px-4 font-semibold text-primary">
          <Phone aria-hidden className="size-6" />
          {t('callCollector')}
        </a>
      )}
      <ErrorNote error={cancel.error} />
      {pickup.status === 'REQUESTED' && (
        <Button tone="plain" disabled={cancel.isPending} onClick={() => cancel.mutate()}>
          {t('cancelRequest')}
        </Button>
      )}
    </Card>
  );
}

function AskForm({ onDone }: { onDone: () => void }) {
  const { t } = useTranslation();
  const client = useQueryClient();
  const [sacks, setSacks] = useState(0);
  const [here, setHere] = useState(false);
  const locate = useMutation({ mutationFn: whereAmI });
  const send = useMutation({
    mutationFn: () => api.post<MyPickup>('/me/pickup', { sacksRequested: sacks, ...(here && { location: locate.data }) }),
    onSuccess: (mine) => {
      client.setQueryData(['pickup'], mine);
      onDone();
    },
  });
  const step = 'inline-flex size-16 items-center justify-center rounded-lg border border-primary text-primary disabled:opacity-40';
  const place = (value: boolean, label: string) => (
    <label className="flex min-h-14 cursor-pointer items-center gap-3 rounded-lg border border-line px-4 has-checked:border-2 has-checked:border-primary has-checked:bg-tint">
      <input
        type="radio"
        name="place"
        className="size-5 accent-primary"
        checked={here === value}
        onChange={() => {
          setHere(value);
          if (value) locate.mutate();
        }}
      />
      {label}
    </label>
  );
  return (
    <form
      className="flex flex-col gap-6"
      onSubmit={(event) => {
        event.preventDefault();
        send.mutate();
      }}
    >
      <div>
        <p className="mb-3 text-xl font-bold">{t('sacksNeeded')}</p>
        <div className="flex items-center justify-between">
          <button type="button" className={step} aria-label="−1" disabled={sacks === 0} onClick={() => setSacks(sacks - 1)}>
            <Minus aria-hidden className="size-8" />
          </button>
          <output className="text-5xl font-bold tabular-nums">{sacks}</output>
          <button type="button" className={step} aria-label="+1" disabled={sacks === 99} onClick={() => setSacks(sacks + 1)}>
            <Plus aria-hidden className="size-8" />
          </button>
        </div>
      </div>
      <fieldset className="flex flex-col gap-3">
        <legend className="mb-3 text-xl font-bold">{t('where')}</legend>
        {place(false, t('usualPlace'))}
        {place(true, t('herePlace'))}
        {here && locate.isPending && <p className="text-muted">{t('findingPlace')}</p>}
        {here && locate.isError && (
          <p role="alert" className="font-medium text-danger">
            {t('noPlace')}
          </p>
        )}
      </fieldset>
      <ErrorNote error={send.error} />
      <Button type="submit" large disabled={send.isPending || (here && !locate.data)}>
        {t('tellCollector')}
      </Button>
      <Button tone="plain" large onClick={onDone}>
        <ArrowLeft aria-hidden className="size-6" />
        {t('back')}
      </Button>
    </form>
  );
}
