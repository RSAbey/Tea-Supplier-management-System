import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { colomboDay, formatKg, MISSED_REASONS, PROBLEM_TYPES } from '@tea/shared';
import type { MissedReason, MyTrip, PickupView, ProblemType, RoundSupplier, TripView, UserView } from '@tea/shared';
import { AlertTriangle, ArrowLeft, CheckCircle2, ChevronRight, MapPin, Phone, Scale, Truck, XCircle } from 'lucide-react';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { api } from '../lib/api.ts';
import { useTracking } from '../lib/tracking.ts';
import { Shell, useDeliveries, WeightForm } from '../ui/personal.tsx';
import { Button, Card, Done, ErrorNote, Field, Loading } from '../ui/ui.tsx';

type Screen =
  | { name: 'home'; done?: 'savedCollector' | 'problemSent' }
  | { name: 'stop'; id: string }
  | { name: 'weigh'; supplier: { id: string; name: string }; sacksToGive: number }
  | { name: 'problem' };

export function CollectorHome({ me }: { me: UserView }) {
  const { t } = useTranslation();
  const [screen, setScreen] = useState<Screen>({ name: 'home' });
  const mine = useQuery({ queryKey: ['trip'], queryFn: () => api.get<MyTrip>('/me/trip'), refetchInterval: 20_000 });
  const trip = mine.data?.trip ?? null;
  const tracking = useTracking(trip !== null);
  const home = (done?: 'savedCollector' | 'problemSent') => setScreen({ name: 'home', ...(done && { done }) });
  const stop = screen.name === 'stop' ? trip?.stops.find((s) => s.id === screen.id) : undefined;

  if (screen.name === 'weigh') {
    return (
      <Shell me={me}>
        <Card>
          <h2 className="mb-4 text-xl font-bold">{t('weightOf', { name: screen.supplier.name })}</h2>
          <WeightForm supplierId={screen.supplier.id} sacksToGive={screen.sacksToGive} onCancel={() => home()} onSaved={() => home('savedCollector')} />
        </Card>
      </Shell>
    );
  }
  if (screen.name === 'problem') {
    return (
      <Shell me={me}>
        <ProblemForm onClose={home} />
      </Shell>
    );
  }
  if (stop?.status === 'ON_THE_WAY') {
    return (
      <Shell me={me}>
        <Stop
          stop={stop}
          onBack={() => home()}
          onWeigh={() =>
            setScreen({ name: 'weigh', supplier: { id: stop.supplierId, name: stop.supplierName }, sacksToGive: stop.sacksLoaded ?? 0 })
          }
        />
      </Shell>
    );
  }
  return (
    <Shell me={me}>
      {screen.name === 'home' && screen.done && <Done>{t(screen.done)}</Done>}
      <ErrorNote error={mine.error} />
      {mine.isPending && <Loading />}
      {trip && (
        <p className={`rounded-lg p-3 ${tracking.failed ? 'border border-danger font-medium text-danger' : 'bg-tint'}`}>
          {t(tracking.failed ? 'noLocation' : 'keepOpen')}
        </p>
      )}
      {trip && <Stops trip={trip} onChoose={(id) => setScreen({ name: 'stop', id })} />}
      {mine.data && !trip && <LoadList key={mine.data.waiting.map((p) => p.id + p.sacksRequested).join()} waiting={mine.data.waiting} />}
      <Button tone="danger" large onClick={() => setScreen({ name: 'problem' })}>
        <AlertTriangle aria-hidden className="size-6 shrink-0" />
        {t('reportProblem')}
      </Button>
      <Others
        skip={new Set([...(trip?.stops ?? []), ...(mine.data?.waiting ?? [])].filter((p) => p.status !== 'MISSED').map((p) => p.supplierId))}
        onChoose={(supplier) => setScreen({ name: 'weigh', supplier, sacksToGive: 0 })}
      />
    </Shell>
  );
}

/** Everything promised must be on the vehicle, or explained, before the trip can start. */
function LoadList({ waiting }: { waiting: PickupView[] }) {
  const { t } = useTranslation();
  const client = useQueryClient();
  const toLoad = waiting.filter((p) => p.sacksRequested > 0);
  const [answers, setAnswers] = useState<Record<string, { loaded: boolean; reason: string }>>({});
  const ready = toLoad.every((p) => answers[p.id]?.loaded || (answers[p.id]?.reason.trim().length ?? 0) >= 3);
  const start = useMutation({
    mutationFn: () =>
      api.post<MyTrip>('/me/trip/start', {
        load: toLoad.map((p) => {
          const { loaded, reason } = answers[p.id]!;
          return { pickupId: p.id, loaded, ...(!loaded && { reason }) };
        }),
      }),
    onSuccess: (next) => client.setQueryData(['trip'], next),
    onError: () => client.invalidateQueries({ queryKey: ['trip'] }),
  });
  const answer = (id: string, loaded: boolean, label: string) => (
    <label className="flex min-h-14 flex-1 cursor-pointer items-center gap-2 rounded-lg border border-line px-3 has-checked:border-2 has-checked:border-primary has-checked:bg-tint">
      <input
        type="radio"
        name={id}
        className="size-5 accent-primary"
        checked={answers[id]?.loaded === loaded}
        onChange={() => setAnswers({ ...answers, [id]: { loaded, reason: '' } })}
      />
      {label}
    </label>
  );
  return (
    <Card className="flex flex-col gap-4">
      <h2 className="text-xl font-bold">{t('stopsWaiting', { count: waiting.length })}</h2>
      <p className="font-semibold">{toLoad.length > 0 ? t('loadFirst') : t('nothingToLoad')}</p>
      {toLoad.map((p) => (
        <fieldset key={p.id} className="border-t border-line pt-3">
          <legend className="sr-only">{p.supplierName}</legend>
          <p className="mb-2">
            <strong>{p.supplierName}</strong>: {t('sacksCount', { count: p.sacksRequested })}
          </p>
          <div className="flex gap-2">
            {answer(p.id, true, t('loaded'))}
            {answer(p.id, false, t('notLoaded'))}
          </div>
          {answers[p.id]?.loaded === false && (
            <div className="mt-3">
              <Field label={t('whyNotLoaded')} value={answers[p.id]!.reason} onChange={(e) => setAnswers({ ...answers, [p.id]: { loaded: false, reason: e.target.value } })} />
            </div>
          )}
        </fieldset>
      ))}
      <ErrorNote error={start.error} />
      <Button large disabled={!ready || start.isPending} onClick={() => start.mutate()}>
        <Truck aria-hidden className="size-7 shrink-0" />
        {t('startTrip')}
      </Button>
    </Card>
  );
}

const row = 'flex min-h-18 w-full items-center justify-between gap-3 rounded-xl border border-line bg-surface p-4 text-left';

function Stops({ trip, onChoose }: { trip: TripView; onChoose: (id: string) => void }) {
  const { t } = useTranslation();
  const client = useQueryClient();
  const left = trip.stops.filter((s) => s.status === 'ON_THE_WAY');
  const finish = useMutation({
    mutationFn: () => api.post<MyTrip>('/me/trip/finish'),
    onSuccess: (next) => client.setQueryData(['trip'], next),
    onError: () => client.invalidateQueries({ queryKey: ['trip'] }),
  });
  return (
    <section className="flex flex-col gap-3">
      <h2 className="text-xl font-bold">{t('stopsLeft', { count: left.length })}</h2>
      {left.map((stop) => (
        <button key={stop.id} type="button" onClick={() => onChoose(stop.id)} className={`${row} hover:bg-tint`}>
          <span>
            <span className="block font-bold">{stop.supplierName}</span>
            <span className="text-muted">{stop.sacksLoaded ? t('giveSacks', { count: stop.sacksLoaded }) : stop.supplierMemberNo}</span>
          </span>
          <ChevronRight aria-hidden className="size-7 shrink-0" />
        </button>
      ))}
      {trip.stops
        .filter((s) => s.status !== 'ON_THE_WAY')
        .map((stop) => (
          <div key={stop.id} className={`${row} bg-transparent`}>
            <span>{stop.supplierName}</span>
            <span className={`flex items-center gap-2 font-semibold ${stop.status === 'COLLECTED' ? 'text-primary' : 'text-danger'}`}>
              {stop.status === 'COLLECTED' ? <CheckCircle2 aria-hidden className="size-6" /> : <XCircle aria-hidden className="size-6" />}
              {t(stop.status === 'COLLECTED' ? 'collected' : 'missed')}
            </span>
          </div>
        ))}
      <ErrorNote error={finish.error} />
      {left.length === 0 && (
        <Button large disabled={finish.isPending} onClick={() => finish.mutate()}>
          {t('finishTrip')}
        </Button>
      )}
    </section>
  );
}

function Stop({ stop, onBack, onWeigh }: { stop: PickupView; onBack: () => void; onWeigh: () => void }) {
  const { t } = useTranslation();
  const client = useQueryClient();
  const [failing, setFailing] = useState(false);
  const miss = useMutation({
    mutationFn: (reason: MissedReason) => api.post<MyTrip>(`/me/trip/stops/${stop.id}/missed`, { reason }),
    onSuccess: (next) => {
      client.setQueryData(['trip'], next);
      onBack();
    },
  });
  const link = 'inline-flex min-h-14 flex-1 items-center justify-center gap-2 rounded-lg border border-primary px-3 text-center font-semibold text-primary';
  return (
    <Card className="flex flex-col gap-5">
      <h2 className="text-2xl font-bold">{stop.supplierName}</h2>
      {failing ? (
        <>
          <p className="text-xl font-bold">{t('whatHappened')}</p>
          {MISSED_REASONS.map((reason) => (
            <Button key={reason} tone="plain" large disabled={miss.isPending} onClick={() => miss.mutate(reason)}>
              {t(`missedReason.${reason}`)}
            </Button>
          ))}
          <ErrorNote error={miss.error} />
        </>
      ) : (
        <>
          <div className="flex gap-3">
            <a className={link} target="_blank" rel="noreferrer" href={`https://www.google.com/maps/dir/?api=1&destination=${stop.location.lat},${stop.location.lng}`}>
              <MapPin aria-hidden className="size-6 shrink-0" />
              {t('openMap')}
            </a>
            <a className={link} href={`tel:${stop.supplierMobile}`}>
              <Phone aria-hidden className="size-6 shrink-0" />
              {t('callSupplier')}
            </a>
          </div>
          {!!stop.sacksLoaded && <p className="rounded-lg bg-warning/25 p-4 text-xl font-bold">{t('giveSacks', { count: stop.sacksLoaded })}</p>}
          <Button large onClick={onWeigh}>
            <Scale aria-hidden className="size-7 shrink-0" />
            {t('enterWeight')}
          </Button>
          <Button tone="danger" large onClick={() => setFailing(true)}>
            {t('couldNotCollect')}
          </Button>
        </>
      )}
      <Button tone="plain" large onClick={failing ? () => setFailing(false) : onBack}>
        <ArrowLeft aria-hidden className="size-6" />
        {t('back')}
      </Button>
    </Card>
  );
}

function ProblemForm({ onClose }: { onClose: (done?: 'problemSent') => void }) {
  const { t } = useTranslation();
  const [type, setType] = useState<ProblemType | null>(null);
  const [note, setNote] = useState('');
  const send = useMutation({ mutationFn: () => api.post('/me/problems', { type, note }), onSuccess: () => onClose('problemSent') });
  return (
    <Card className="flex flex-col gap-4">
      <h2 className="text-xl font-bold">{t('whatHappened')}</h2>
      {PROBLEM_TYPES.map((option) => (
        <label key={option} className="flex min-h-14 cursor-pointer items-center gap-3 rounded-lg border border-line px-4 has-checked:border-2 has-checked:border-primary has-checked:bg-tint">
          <input type="radio" name="problem" className="size-5 accent-primary" checked={type === option} onChange={() => setType(option)} />
          {t(`problem.${option}`)}
        </label>
      ))}
      <Field label={t('tellMore')} maxLength={300} value={note} onChange={(e) => setNote(e.target.value)} />
      <ErrorNote error={send.error} />
      <Button large disabled={!type || send.isPending} onClick={() => send.mutate()}>
        {t('send')}
      </Button>
      <Button tone="plain" large onClick={() => onClose()}>
        <ArrowLeft aria-hidden className="size-6" />
        {t('back')}
      </Button>
    </Card>
  );
}

/** Suppliers who did not ask for a pickup, but whose leaf the collector may still take. */
function Others({ skip, onChoose }: { skip: Set<string>; onChoose: (supplier: { id: string; name: string }) => void }) {
  const { t } = useTranslation();
  const round = useQuery({ queryKey: ['round'], queryFn: () => api.get<RoundSupplier[]>('/me/round') });
  const deliveries = useDeliveries(colomboDay());
  const today = new Map(deliveries.data?.items.map((d) => [d.supplierId, d.collectorReading]));
  const others = round.data?.filter((s) => !skip.has(s.id));
  return (
    <section className="flex flex-col gap-3">
      <ErrorNote error={round.error ?? deliveries.error} />
      {round.data?.length === 0 && <p className="text-muted">{t('noRound')}</p>}
      {!!others?.length && <h2 className="mt-2 text-xl font-bold">{t('others')}</h2>}
      {others?.map((supplier) => {
        const reading = today.get(supplier.id);
        return (
          <button key={supplier.id} type="button" onClick={() => onChoose(supplier)} className={`${row} hover:bg-tint`}>
            <span>
              <span className="block font-bold">{supplier.name}</span>
              <span className={reading ? 'font-semibold text-primary' : 'text-muted'}>
                {reading ? t('recordedToday', { weight: formatKg(reading.grossGrams) }) : supplier.memberNo}
              </span>
            </span>
            <ChevronRight aria-hidden className="size-7 shrink-0" />
          </button>
        );
      })}
    </section>
  );
}
