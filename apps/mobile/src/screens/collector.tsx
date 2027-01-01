import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { colomboDay, formatKg, MISSED_REASONS, PROBLEM_TYPES } from '@tea/shared';
import type { MyTrip, PickupView, ProblemType, RoundSupplier, TripView, UserView } from '@tea/shared';
import { useCallback, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Linking, Pressable, StyleSheet, View } from 'react-native';
import { api } from '../lib/api.ts';
import { doneOnPhone } from '../lib/on-phone.ts';
import { useQueue } from '../lib/sync.ts';
import { useTracking } from '../lib/tracking.ts';
import { Home, Screen } from '../ui/screen.tsx';
import { LoadProblem, Messages, Outbox, useDeliveries, WeightEntry } from '../ui/shared.tsx';
import { colors } from '../ui/theme.ts';
import { Button, Card, Choice, ErrorNote, Field, Icon, Loading, Note, T, type IconName } from '../ui/ui.tsx';

type Step =
  | { name: 'home'; done?: 'savedCollector' | 'problemSent' }
  | { name: 'stop'; id: string }
  | { name: 'missed'; id: string }
  | { name: 'weigh'; supplier: { id: string; name: string }; sacksToGive: number }
  | { name: 'problem' };

export function CollectorHome({ user }: { user: UserView }) {
  const { t } = useTranslation();
  const [step, setStep] = useState<Step>({ name: 'home' });
  const { waiting: unsent, refused, add } = useQueue();
  const mine = useQuery({ queryKey: ['trip'], queryFn: () => api.get<MyTrip>('/me/trip'), refetchInterval: 20_000 });
  const trip = mine.data?.trip ?? null;
  const tracking = useTracking(mine.data && trip !== null);
  const onPhone = doneOnPhone(trip, unsent);
  const home = useCallback(() => setStep({ name: 'home' }), []);
  const stop = 'id' in step ? trip?.stops.find((s) => s.id === step.id && s.status === 'ON_THE_WAY') : undefined;

  if (step.name === 'weigh') {
    return (
      <WeightEntry
        title={t('weightOf', { name: step.supplier.name })}
        supplier={step.supplier}
        sacksToGive={step.sacksToGive}
        onBack={home}
        onSaved={() => setStep({ name: 'home', done: 'savedCollector' })}
      />
    );
  }
  if (step.name === 'problem') return <Problem onBack={home} onSent={() => setStep({ name: 'home', done: 'problemSent' })} />;
  if (stop && step.name === 'missed') {
    return (
      <Screen title={t('whatHappened')} onBack={() => setStep({ name: 'stop', id: stop.id })}>
        <T size="large" bold>
          {stop.supplierName}
        </T>
        {MISSED_REASONS.map((reason) => (
          <Button
            key={reason}
            tone="plain"
            icon={MISSED_ICONS[reason]}
            label={t(`missedReason.${reason}`)}
            onPress={() => {
              add({ kind: 'missed', target: stop.id, name: stop.supplierName, body: { reason } });
              setStep({ name: 'home', done: 'savedCollector' });
            }}
          />
        ))}
      </Screen>
    );
  }
  if (stop) {
    return (
      <Stop
        stop={stop}
        onBack={home}
        onMissed={() => setStep({ name: 'missed', id: stop.id })}
        onWeigh={() => setStep({ name: 'weigh', supplier: { id: stop.supplierId, name: stop.supplierName }, sacksToGive: stop.sacksLoaded ?? 0 })}
      />
    );
  }
  const left = trip?.stops.filter((s) => s.status === 'ON_THE_WAY' && !onPhone.has(s.id)) ?? [];
  const done = step.name === 'home' && unsent.length === 0 && refused.length === 0 ? step.done : undefined;
  return (
    <Home user={user} footer={trip && left.length === 0 && <Finish unsent={unsent.length > 0} />}>
      {done && <Note tone="done">{t(done)}</Note>}
      <Outbox />
      <LoadProblem queries={[mine]} />
      <Messages />
      {mine.isPending && <Loading />}
      {trip &&
        (tracking.failed ? (
          <>
            <Note tone="error" icon="map-marker-off">{t('trackingOff')}</Note>
            <Button tone="plain" icon="cog" label={t('openSettings')} onPress={() => void Linking.openSettings()} />
          </>
        ) : (
          <Note tone="done" icon="map-marker-radius">{t('trackingOn')}</Note>
        ))}
      {trip && <Stops trip={trip} left={left} onPhone={onPhone} onChoose={(id) => setStep({ name: 'stop', id })} />}
      {mine.data && !trip && <LoadList key={mine.data.waiting.map((p) => p.id + p.sacksRequested).join()} waiting={mine.data.waiting} />}
      <Button tone="danger" icon="alert" label={t('reportProblem')} onPress={() => setStep({ name: 'problem' })} />
      <Others
        skip={new Set([...(trip?.stops ?? []), ...(mine.data?.waiting ?? [])].filter((p) => p.status !== 'MISSED').map((p) => p.supplierId))}
        onChoose={(supplier) => setStep({ name: 'weigh', supplier, sacksToGive: 0 })}
      />
    </Home>
  );
}

const MISSED_ICONS = { NOBODY_THERE: 'account-off', NO_LEAVES: 'leaf-off', ROAD_CLOSED: 'road-variant', NO_ROOM: 'truck' } as const satisfies Record<string, IconName>;
const PROBLEM_ICONS = { BREAKDOWN: 'car-wrench', ROAD: 'road-variant', DELAY: 'clock-alert-outline', WEATHER: 'weather-pouring', CANNOT_COME: 'account-off' } as const satisfies Record<ProblemType, IconName>;

function useTripChange(path: string) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (body?: unknown) => api.post<MyTrip>(path, body),
    onSuccess: (next) => client.setQueryData(['trip'], next),
    onError: () => client.invalidateQueries({ queryKey: ['trip'] }),
  });
}

/** Everything promised must be on the vehicle, or explained, before the trip can start. */
function LoadList({ waiting }: { waiting: PickupView[] }) {
  const { t } = useTranslation();
  const toLoad = waiting.filter((p) => p.sacksRequested > 0);
  const [answers, setAnswers] = useState<Record<string, { loaded: boolean; reason: string }>>({});
  const ready = toLoad.every((p) => answers[p.id]?.loaded || (answers[p.id]?.reason.trim().length ?? 0) >= 3);
  const start = useTripChange('/me/trip/start');
  const begin = () =>
    start.mutate({
      load: toLoad.map((p) => {
        const { loaded, reason } = answers[p.id]!;
        return { pickupId: p.id, loaded, ...(!loaded && { reason }) };
      }),
    });
  const set = (id: string, loaded: boolean, reason = '') => setAnswers({ ...answers, [id]: { loaded, reason } });
  return (
    <Card>
      <T size="large" heading>
        {t('stopsWaiting', { count: waiting.length })}
      </T>
      <T bold>{toLoad.length > 0 ? t('loadFirst') : t('nothingToLoad')}</T>
      {toLoad.map((p) => (
        <View key={p.id} role="radiogroup" aria-label={p.supplierName} style={styles.load}>
          <T bold>{`${p.supplierName}: ${t('sacksCount', { count: p.sacksRequested })}`}</T>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 }}>
            <Choice style={styles.half} label={t('loaded')} chosen={answers[p.id]?.loaded === true} onPress={() => set(p.id, true)} />
            <Choice style={styles.half} label={t('notLoaded')} chosen={answers[p.id]?.loaded === false} onPress={() => set(p.id, false)} />
          </View>
          {answers[p.id]?.loaded === false && <Field label={t('whyNotLoaded')} value={answers[p.id]!.reason} onChangeText={(text) => set(p.id, false, text)} />}
        </View>
      ))}
      <T color={colors.textMuted}>{t('trackingOn')}</T>
      <ErrorNote error={start.error} />
      <Button icon="truck" label={t('startTrip')} disabled={!ready} busy={start.isPending} onPress={begin} />
    </Card>
  );
}

function Finish({ unsent }: { unsent: boolean }) {
  const { t } = useTranslation();
  const finish = useTripChange('/me/trip/finish');
  return (
    <>
      {unsent && <T bold>{t('sendBeforeFinish')}</T>}
      <ErrorNote error={finish.error} />
      <Button icon="flag-checkered" label={t('finishTrip')} disabled={unsent} busy={finish.isPending} onPress={() => finish.mutate(undefined)} />
    </>
  );
}

function Row({ title, detail, strong = false, onPress }: { title: string; detail: string; strong?: boolean; onPress: () => void }) {
  return (
    <Pressable role="button" onPress={onPress} style={({ pressed }) => [styles.row, pressed && { backgroundColor: colors.tint }]}>
      <View style={{ flex: 1 }}>
        <T size="large" bold>
          {title}
        </T>
        <T bold={strong} color={strong ? colors.primary : colors.textMuted}>
          {detail}
        </T>
      </View>
      <Icon name="chevron-right" size={34} color={colors.primary} />
    </Pressable>
  );
}

function Stops({ trip, left, onPhone, onChoose }: { trip: TripView; left: PickupView[]; onPhone: Set<string>; onChoose: (id: string) => void }) {
  const { t } = useTranslation();
  const finished = trip.stops.filter((s) => !left.includes(s));
  const result = (stop: PickupView) => {
    if (onPhone.has(stop.id)) return { icon: 'cellphone-arrow-down', color: colors.text, text: t('onPhone') } as const;
    if (stop.status === 'COLLECTED') return { icon: 'check-circle', color: colors.primary, text: t('collected') } as const;
    return { icon: 'close-circle', color: colors.danger, text: t('missed') } as const;
  };
  return (
    <View style={{ gap: 12 }}>
      <T size="large" heading>
        {t('stopsLeft', { count: left.length })}
      </T>
      {left.map((stop) => (
        <Row
          key={stop.id}
          title={stop.supplierName}
          detail={stop.sacksLoaded ? t('giveSacks', { count: stop.sacksLoaded }) : stop.supplierMemberNo}
          onPress={() => onChoose(stop.id)}
        />
      ))}
      {finished.map((stop) => {
        const { icon, color, text } = result(stop);
        return (
          <View key={stop.id} style={[styles.row, { backgroundColor: 'transparent' }]}>
            <View style={{ flex: 1 }}>
              <T>{stop.supplierName}</T>
              <T bold color={color}>
                {text}
              </T>
            </View>
            <Icon name={icon} color={color} />
          </View>
        );
      })}
    </View>
  );
}

function Stop({ stop, onBack, onWeigh, onMissed }: { stop: PickupView; onBack: () => void; onWeigh: () => void; onMissed: () => void }) {
  const { t } = useTranslation();
  const { lat, lng } = stop.location;
  return (
    <Screen
      title={stop.supplierName}
      onBack={onBack}
      footer={
        <>
          <Button icon="scale" label={t('enterWeight')} onPress={onWeigh} />
          <Button tone="danger" icon="close" label={t('couldNotCollect')} onPress={onMissed} />
        </>
      }
    >
      {!!stop.sacksLoaded && (
        <Card style={{ backgroundColor: colors.warningTint, borderColor: colors.warning, flexDirection: 'row', alignItems: 'center' }}>
          <Icon name="sack" size={40} />
          <T size="title" bold style={{ flex: 1 }}>
            {t('giveSacks', { count: stop.sacksLoaded })}
          </T>
        </Card>
      )}
      <Button tone="plain" icon="directions" label={t('openMap')} onPress={() => void Linking.openURL(`https://www.google.com/maps/dir/?api=1&destination=${lat},${lng}`)} />
      <Button tone="plain" icon="phone" label={t('callSupplier')} onPress={() => void Linking.openURL(`tel:${stop.supplierMobile}`)} />
    </Screen>
  );
}

function Problem({ onBack, onSent }: { onBack: () => void; onSent: () => void }) {
  const { t } = useTranslation();
  const [type, setType] = useState<ProblemType | null>(null);
  const [note, setNote] = useState('');
  const send = useMutation({ mutationFn: () => api.post('/me/problems', { type, note }), onSuccess: onSent });
  return (
    <Screen
      title={t('whatHappened')}
      onBack={onBack}
      footer={
        <>
          <ErrorNote error={send.error} />
          <Button icon="send" label={t('send')} disabled={!type} busy={send.isPending} onPress={() => send.mutate()} />
        </>
      }
    >
      <View role="radiogroup" style={{ gap: 12 }}>
        {PROBLEM_TYPES.map((option) => (
          <View key={option} style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
            <Icon name={PROBLEM_ICONS[option]} size={34} color={colors.textMuted} />
            <Choice style={{ flex: 1 }} label={t(`problem.${option}`)} chosen={type === option} onPress={() => setType(option)} />
          </View>
        ))}
      </View>
      <Field label={t('tellMore')} maxLength={300} value={note} onChangeText={setNote} />
    </Screen>
  );
}

/** Suppliers who did not ask for a pickup, but whose leaf the collector may still take. */
function Others({ skip, onChoose }: { skip: Set<string>; onChoose: (supplier: { id: string; name: string }) => void }) {
  const { t } = useTranslation();
  const { waiting } = useQueue();
  const round = useQuery({ queryKey: ['round'], queryFn: () => api.get<RoundSupplier[]>('/me/round') });
  const today = colomboDay();
  const deliveries = useDeliveries(today);
  const recorded = new Map(deliveries.data?.items.map((d) => [d.supplierId, d.collectorReading?.grossGrams]));
  for (const item of waiting) {
    if (item.kind === 'reading' && colomboDay(new Date(item.at)) === today) recorded.set(item.target, item.body.grossGrams);
  }
  const others = round.data?.filter((s) => !skip.has(s.id)) ?? [];
  return (
    <View style={{ gap: 12 }}>
      {round.data?.length === 0 && <T color={colors.textMuted}>{t('noRound')}</T>}
      {others.length > 0 && (
        <T size="large" heading>
          {t('others')}
        </T>
      )}
      {others.map((supplier) => {
        const grams = recorded.get(supplier.id);
        return (
          <Row key={supplier.id} title={supplier.name} strong={!!grams} detail={grams ? t('recordedToday', { weight: formatKg(grams) }) : supplier.memberNo} onPress={() => onChoose(supplier)} />
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  load: { gap: 10, borderTopWidth: 1, borderTopColor: colors.line, paddingTop: 14 },
  half: { flexGrow: 1, flexBasis: 140 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 76, borderRadius: 14, borderWidth: 1, borderColor: colors.line, backgroundColor: colors.surface, paddingHorizontal: 18, paddingVertical: 10 },
});
