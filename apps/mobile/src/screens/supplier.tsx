import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { colomboTime, distanceBetween, formatKg, formatMoney } from '@tea/shared';
import type { AccountView, MyPickup, UserView } from '@tea/shared';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Linking, View } from 'react-native';
import { api } from '../lib/api.ts';
import { useQueue } from '../lib/sync.ts';
import { whereAmI } from '../lib/tracking.ts';
import { Home, Screen } from '../ui/screen.tsx';
import { Breakdown, LoadProblem, Messages, Outbox, useDeliveries, WeightEntry } from '../ui/shared.tsx';
import { colors } from '../ui/theme.ts';
import { Button, Card, Choice, ErrorNote, Icon, Loading, Note, StatusChip, Stepper, T, type IconName } from '../ui/ui.tsx';

export function SupplierHome({ user }: { user: UserView }) {
  const { t } = useTranslation();
  const [step, setStep] = useState<'home' | 'asking' | 'weighing' | 'saved'>('home');
  const { waiting: unsent, refused } = useQueue();
  const price = useQuery({ queryKey: ['price'], queryFn: () => api.get<{ centsPerKg: number | null }>('/prices/today') });
  const account = useQuery({ queryKey: ['account'], queryFn: () => api.get<AccountView>('/me/account') });
  const mine = useQuery({ queryKey: ['pickup'], queryFn: () => api.get<MyPickup>('/me/pickup'), refetchInterval: 30_000 });
  const deliveries = useDeliveries();

  if (step === 'asking') return <AskForm onDone={() => setStep('home')} />;
  if (step === 'weighing') {
    return <WeightEntry title={t('yourWeight')} onSaved={() => setStep('saved')} onBack={() => setStep('home')} />;
  }
  const status = mine.data?.pickup?.status;
  const collectorKnows = status === 'REQUESTED' || status === 'ON_THE_WAY';
  // Before the leaf is collected the main button asks for a pickup. Afterwards it asks for the weight.
  const weighFirst = status === 'COLLECTED' || collectorKnows;
  const weigh = <Button tone={weighFirst ? 'primary' : 'plain'} icon="scale" label={t('myWeight')} onPress={() => setStep('weighing')} />;
  const ask = <Button tone={weighFirst ? 'plain' : 'primary'} icon="leaf" label={t('leavesReady')} onPress={() => setStep('asking')} />;
  return (
    <Home
      user={user}
      footer={
        <>
          {weighFirst && weigh}
          {!collectorKnows && ask}
          {!weighFirst && weigh}
        </>
      }
    >
      {step === 'saved' && unsent.length === 0 && refused.length === 0 && <Note tone="done">{t('saved')}</Note>}
      <Outbox />
      <LoadProblem queries={[price, account, mine, deliveries]} />
      <Messages />
      {mine.data?.pickup && <TodayCard mine={mine.data} />}
      <Card>
        <Figure icon="tag-outline" label={t('priceToday')} value={price.data && (price.data.centsPerKg === null ? t('noPriceYet') : formatMoney(price.data.centsPerKg))} />
        <Figure icon="cash" label={t('moneyToReceive')} value={account.data && formatMoney(account.data.payableCents)} />
      </Card>
      <T size="large" heading>
        {t('myLeaves')}
      </T>
      {deliveries.isPending && <Loading />}
      {deliveries.data?.items.length === 0 && <T color={colors.textMuted}>{t('noLeaves')}</T>}
      {deliveries.data?.items.map((delivery) => (
        <Card key={delivery.id}>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
            <T bold>{delivery.businessDate}</T>
            <StatusChip status={delivery.status} />
          </View>
          {delivery.weights ? (
            <Breakdown delivery={delivery} />
          ) : (
            delivery.supplierReading && <T>{`${t('yourWeight')}: ${formatKg(delivery.supplierReading.grossGrams)}`}</T>
          )}
        </Card>
      ))}
    </Home>
  );
}

function Figure({ icon, label, value }: { icon: IconName; label: string; value: string | undefined }) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 14 }}>
      <Icon name={icon} size={34} color={colors.primary} />
      <View style={{ flex: 1 }}>
        <T color={colors.textMuted}>{label}</T>
        <T size="number" bold>
          {value ?? '…'}
        </T>
      </View>
    </View>
  );
}

const PICKUP = {
  REQUESTED: { icon: 'clock-outline', text: 'pickupRequested' },
  ON_THE_WAY: { icon: 'truck', text: 'pickupOnTheWay' },
  COLLECTED: { icon: 'check-circle', text: 'pickupCollected' },
  MISSED: { icon: 'close-circle', text: 'pickupMissed' },
  CANCELLED: { icon: 'close-circle', text: 'cancelRequest' },
} as const;

/** Rounded, because a phone's position is only roughly right. */
const distance = (metres: number) => (metres < 950 ? `${Math.max(1, Math.round(metres / 50)) * 50} m` : `${(metres / 1000).toFixed(1)} km`);

function TodayCard({ mine }: { mine: MyPickup }) {
  const { t } = useTranslation();
  const client = useQueryClient();
  const pickup = mine.pickup!;
  const collector = mine.collector!;
  const { position } = mine;
  const cancel = useMutation({
    mutationFn: () => api.post<MyPickup>('/me/pickup/cancel'),
    onSuccess: (next) => client.setQueryData(['pickup'], next),
    onError: () => client.invalidateQueries({ queryKey: ['pickup'] }),
  });
  const { icon, text } = PICKUP[pickup.status];
  const missed = pickup.status === 'MISSED';
  return (
    <Card style={{ borderColor: missed ? colors.danger : colors.primary, borderWidth: 2 }}>
      <View role="status" style={{ flexDirection: 'row', alignItems: 'center', gap: 14 }}>
        <Icon name={icon} size={40} color={missed ? colors.danger : colors.primary} />
        <T size="large" bold style={{ flex: 1 }}>
          {t(text, { name: collector.name })}
        </T>
      </View>
      {pickup.missedReason && <T>{t(`missedReason.${pickup.missedReason}`)}</T>}
      {pickup.status === 'ON_THE_WAY' &&
        (position ? (
          <>
            <T size="title" bold>
              {t('collectorAway', { distance: distance(distanceBetween(position, pickup.location)) })}
            </T>
            <T color={colors.textMuted}>{`${collector.vehicleNumber} · ${t('seenAt', { time: colomboTime(position.recordedAt) })}`}</T>
            <Button
              tone="plain"
              icon="map-marker"
              label={t('seeOnMap')}
              onPress={() => void Linking.openURL(`https://www.google.com/maps/search/?api=1&query=${position.lat},${position.lng}`)}
            />
          </>
        ) : (
          <T color={colors.textMuted}>{t('noPosition')}</T>
        ))}
      {(pickup.status === 'ON_THE_WAY' || pickup.status === 'REQUESTED') && (
        <Button tone="plain" icon="phone" label={t('callCollector')} onPress={() => void Linking.openURL(`tel:${collector.mobile}`)} />
      )}
      <ErrorNote error={cancel.error} />
      {pickup.status === 'REQUESTED' && <Button tone="danger" icon="close" label={t('cancelRequest')} busy={cancel.isPending} onPress={() => cancel.mutate()} />}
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
  return (
    <Screen
      title={t('leavesReady')}
      onBack={onDone}
      footer={
        <>
          <ErrorNote error={send.error} />
          <Button icon="send" label={t('tellCollector')} disabled={here && !locate.data} busy={send.isPending} onPress={() => send.mutate()} />
        </>
      }
    >
      <Card>
        <Stepper label={t('sacksNeeded')} value={sacks} onChange={setSacks} />
      </Card>
      <Card>
        <T bold>{t('where')}</T>
        <Choice label={t('usualPlace')} chosen={!here} onPress={() => setHere(false)} />
        <Choice
          label={t('herePlace')}
          chosen={here}
          onPress={() => {
            setHere(true);
            locate.mutate();
          }}
        />
        {here && locate.isPending && <T color={colors.textMuted}>{t('findingPlace')}</T>}
        {here && locate.isError && <Note tone="error">{t('noPlace')}</Note>}
      </Card>
    </Screen>
  );
}
