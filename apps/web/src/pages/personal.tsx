/** The simple pages for suppliers and collectors who use the website instead of the app. */
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { colomboDay, formatKg, formatMoney, parseKg } from '@tea/shared';
import type { AccountView, DeliveryView, Page, RoundSupplier, UserView } from '@tea/shared';
import { ArrowLeft, ChevronRight, LogOut, Scale } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { api } from '../lib/api.ts';
import { useSetMe } from '../lib/session.ts';
import { Breakdown } from '../ui/breakdown.tsx';
import { LanguagePicker } from '../ui/language.tsx';
import { Button, Card, Done, ErrorNote, Field, Loading, StatusChip } from '../ui/ui.tsx';

function Shell({ me, children }: { me: UserView; children: ReactNode }) {
  const { t } = useTranslation();
  const setMe = useSetMe();
  const signOut = useMutation({ mutationFn: () => api.post('/auth/sign-out'), onSuccess: () => setMe(null) });
  return (
    <div className="mx-auto flex max-w-lg flex-col gap-5 p-4 pb-16 text-lg">
      <header className="flex items-center justify-between gap-3">
        <h1 className="text-2xl font-bold">{t('hello', { name: me.name })}</h1>
        <Button tone="plain" className="shrink-0 whitespace-nowrap" onClick={() => signOut.mutate()}>
          <LogOut aria-hidden className="size-5" />
          {t('signOut')}
        </Button>
      </header>
      <LanguagePicker />
      <main className="flex flex-col gap-5">{children}</main>
    </div>
  );
}

const useDeliveries = (from?: string) =>
  useQuery({ queryKey: ['deliveries', from], queryFn: () => api.get<Page<DeliveryView>>('/deliveries', { from, limit: 100 }) });

/** Asks for a weight, shows it back in large type, and saves only after a second tap. */
function WeightForm({ supplierId, onSaved, onCancel }: { supplierId?: string; onSaved: () => void; onCancel: () => void }) {
  const { t } = useTranslation();
  const client = useQueryClient();
  const [kg, setKg] = useState('');
  const [sacks, setSacks] = useState('1');
  const [checking, setChecking] = useState(false);
  // One key per entry: trying again after a lost connection does not record it twice.
  const [key, setKey] = useState(() => crypto.randomUUID());
  const grams = parseKg(kg);
  const sackCount = /^\d{1,3}$/.test(sacks) ? Number(sacks) : null;
  const save = useMutation({
    mutationFn: () =>
      api.post('/deliveries/readings', { supplierId, grossGrams: grams, sackCount }, { 'Idempotency-Key': key }),
    onSuccess: async () => {
      await client.invalidateQueries({ queryKey: ['deliveries'] });
      onSaved();
    },
  });

  if (checking && grams !== null && sackCount !== null) {
    return (
      <div className="flex flex-col gap-4">
        <h2 className="text-xl font-bold">{t('checkWeight')}</h2>
        <p className="text-4xl font-bold tabular-nums">{formatKg(grams)}</p>
        <p>
          {t('sacks')}: <strong>{sackCount}</strong>
        </p>
        <ErrorNote error={save.error} />
        <Button large disabled={save.isPending} onClick={() => save.mutate()}>
          {t('yesSave')}
        </Button>
        <Button
          tone="plain"
          large
          disabled={save.isPending}
          onClick={() => {
            save.reset();
            setKey(crypto.randomUUID());
            setChecking(false);
          }}
        >
          {t('noChange')}
        </Button>
      </div>
    );
  }
  return (
    <form
      className="flex flex-col gap-5"
      onSubmit={(event) => {
        event.preventDefault();
        setChecking(true);
      }}
    >
      <Field label={t('fullWeight')} className="min-h-16 text-3xl font-bold" inputMode="decimal" autoFocus value={kg} onChange={(e) => setKg(e.target.value)} />
      <Field label={t('sacks')} className="min-h-16 text-3xl font-bold" inputMode="numeric" value={sacks} onChange={(e) => setSacks(e.target.value)} />
      <Button type="submit" large disabled={!grams || sackCount === null}>
        {t('next')}
      </Button>
      <Button tone="plain" large onClick={onCancel}>
        <ArrowLeft aria-hidden className="size-6" />
        {t('back')}
      </Button>
    </form>
  );
}

export function SupplierHome({ me }: { me: UserView }) {
  const { t } = useTranslation();
  const [step, setStep] = useState<'home' | 'entering' | 'saved'>('home');
  const price = useQuery({ queryKey: ['price'], queryFn: () => api.get<{ centsPerKg: number | null }>('/prices/today') });
  const account = useQuery({ queryKey: ['account'], queryFn: () => api.get<AccountView>('/me/account') });
  const deliveries = useDeliveries();

  if (step === 'entering') {
    return (
      <Shell me={me}>
        <Card>
          <WeightForm onSaved={() => setStep('saved')} onCancel={() => setStep('home')} />
        </Card>
      </Shell>
    );
  }
  return (
    <Shell me={me}>
      {step === 'saved' && <Done>{t('saved')}</Done>}
      <ErrorNote error={price.error ?? account.error ?? deliveries.error} />
      <Card>
        <p className="text-muted">{t('priceToday')}</p>
        <p className="text-3xl font-bold tabular-nums">
          {price.data && (price.data.centsPerKg === null ? t('noPriceYet') : formatMoney(price.data.centsPerKg))}
        </p>
        <p className="mt-4 text-muted">{t('moneyToReceive')}</p>
        <p className="text-3xl font-bold tabular-nums">{account.data && formatMoney(account.data.payableCents)}</p>
      </Card>
      <Button large onClick={() => setStep('entering')}>
        <Scale aria-hidden className="size-7" />
        {t('myWeight')}
      </Button>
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

export function CollectorHome({ me }: { me: UserView }) {
  const { t } = useTranslation();
  const [chosen, setChosen] = useState<RoundSupplier | null>(null);
  const [saved, setSaved] = useState(false);
  const round = useQuery({ queryKey: ['round'], queryFn: () => api.get<RoundSupplier[]>('/me/round') });
  const deliveries = useDeliveries(colomboDay());

  if (chosen) {
    return (
      <Shell me={me}>
        <Card>
          <h2 className="mb-4 text-xl font-bold">{t('weightOf', { name: chosen.name })}</h2>
          <WeightForm
            supplierId={chosen.id}
            onCancel={() => setChosen(null)}
            onSaved={() => {
              setSaved(true);
              setChosen(null);
            }}
          />
        </Card>
      </Shell>
    );
  }
  const today = new Map(deliveries.data?.items.map((d) => [d.supplierId, d.collectorReading]));
  return (
    <Shell me={me}>
      {saved && <Done>{t('savedCollector')}</Done>}
      <ErrorNote error={round.error ?? deliveries.error} />
      <h2 className="text-xl font-bold">{t('myRound')}</h2>
      {round.isPending && <Loading />}
      <p className="text-muted">{round.data?.length === 0 ? t('noRound') : t('chooseSupplier')}</p>
      <ul className="flex flex-col gap-3">
        {round.data?.map((supplier) => {
          const reading = today.get(supplier.id);
          return (
            <li key={supplier.id}>
              <button
                type="button"
                onClick={() => setChosen(supplier)}
                className="flex min-h-18 w-full items-center justify-between gap-3 rounded-xl border border-line bg-surface p-4 text-left hover:bg-tint"
              >
                <span>
                  <span className="block font-bold">{supplier.name}</span>
                  <span className={reading ? 'font-semibold text-primary' : 'text-muted'}>
                    {reading ? t('recordedToday', { weight: formatKg(reading.grossGrams) }) : supplier.memberNo}
                  </span>
                </span>
                <ChevronRight aria-hidden className="size-7 shrink-0" />
              </button>
            </li>
          );
        })}
      </ul>
    </Shell>
  );
}
