/** Parts that both suppliers and collectors see. */
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { colomboTime, formatKg, formatMoney, parseKg, readingInput } from '@tea/shared';
import type { DeliveryView, NoticeView, Page } from '@tea/shared';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { StyleSheet, View } from 'react-native';
import { api } from '../lib/api.ts';
import { RequestError } from '../lib/request.ts';
import type { QueueItem } from '../lib/queue.ts';
import { useQueue } from '../lib/sync.ts';
import { Screen } from './screen.tsx';
import { colors } from './theme.ts';
import { Button, Card, ErrorNote, Field, Icon, Note, Stepper, T } from './ui.tsx';

export const useDeliveries = (from?: string) =>
  useQuery({
    queryKey: ['deliveries', from],
    queryFn: () => api.get<Page<DeliveryView>>(`/deliveries?limit=50${from ? `&from=${from}` : ''}`),
  });

/** Without signal the last known answers stay on the screen, with a calm note instead of an error. */
export function LoadProblem({ queries }: { queries: { error: unknown; data: unknown }[] }) {
  const { t } = useTranslation();
  const failed = queries.find((q) => q.error);
  if (!failed) return null;
  const offline = failed.error instanceof RequestError && failed.error.code === 'OFFLINE';
  if (offline && queries.every((q) => q.data !== undefined)) return <Note tone="warning" icon="signal-off">{t('noSignal')}</Note>;
  return <ErrorNote error={failed.error} />;
}

const itemText = (item: QueueItem) => (item.kind === 'reading' ? formatKg(item.body.grossGrams) : null);

/** What is still on the phone, and what the server refused. */
export function Outbox() {
  const { t } = useTranslation();
  const { waiting, refused, send, retry, remove } = useQueue();
  return (
    <>
      {waiting.length > 0 && (
        <Card style={{ borderColor: colors.warning, borderWidth: 1.5, backgroundColor: colors.warningTint }}>
          <View role="status" style={styles.row}>
            <Icon name="cellphone-arrow-down" />
            <T bold style={styles.fill}>
              {t('savedOnPhone')}
            </T>
          </View>
          <T>{t('waitingToSend', { count: waiting.length })}</T>
          <Button tone="plain" icon="send" label={t('sendNow')} onPress={() => void send()} />
        </Card>
      )}
      {refused.map((item) => (
        <Card key={item.id} style={{ borderColor: colors.danger, borderWidth: 1.5 }}>
          <Note tone="error">{t('notAccepted')}</Note>
          <T size="large" bold>
            {[item.name, itemText(item)].filter(Boolean).join(': ')}
          </T>
          <T>{t(`error.${item.refused!}`)}</T>
          <T>{t('tellFactory')}</T>
          <Button tone="plain" icon="refresh" label={t('tryAgain')} onPress={() => retry(item.id)} />
          <Button tone="danger" icon="delete-outline" label={t('remove')} onPress={() => remove(item.id)} />
        </Card>
      ))}
    </>
  );
}

export function Messages() {
  const { t } = useTranslation();
  const client = useQueryClient();
  const notices = useQuery({ queryKey: ['notices'], queryFn: () => api.get<NoticeView[]>('/me/notices'), refetchInterval: 20_000 });
  const markRead = useMutation({
    mutationFn: () => api.post('/me/notices/read'),
    onSuccess: () => client.invalidateQueries({ queryKey: ['notices'] }),
  });
  const unread = notices.data?.filter((n) => !n.read) ?? [];
  if (unread.length === 0) return null;
  return (
    <Card style={{ borderColor: colors.info, borderWidth: 2 }}>
      <View style={styles.row}>
        <Icon name="bell" color={colors.info} />
        <T size="large" heading color={colors.info}>
          {t('messages')}
        </T>
      </View>
      {unread.map((notice) => (
        <View key={notice.id} style={styles.row}>
          <T size="small" color={colors.textMuted}>
            {colomboTime(notice.at)}
          </T>
          <T bold style={styles.fill}>
            {t(`notice.${notice.type}`, { name: notice.name, weight: notice.weight })}
          </T>
        </View>
      ))}
      <Button tone="plain" icon="check" label={t('gotIt')} busy={markRead.isPending} onPress={() => markRead.mutate()} />
    </Card>
  );
}

/** Every step from the full weight to the money, so a supplier can check it. */
export function Breakdown({ delivery }: { delivery: DeliveryView }) {
  const { t } = useTranslation();
  const { weights, centsPerKg, amountCents } = delivery;
  if (!weights) return null;
  const line = (label: string, value: string, strong = false) => (
    <View style={[styles.line, strong && styles.strong]}>
      <T bold={strong} style={styles.fill}>
        {label}
      </T>
      <T bold={strong}>{value}</T>
    </View>
  );
  return (
    <View>
      {line(t('gross'), formatKg(weights.grossGrams))}
      {line(`${t('sackWeight')} (${weights.sackCount})`, `− ${formatKg(weights.sackTotalGrams)}`)}
      {line(t('water'), `− ${formatKg(weights.waterGrams)}`)}
      {line(t('unfit'), `− ${formatKg(weights.unfitGrams)}`)}
      {line(t('net'), formatKg(weights.netGrams), true)}
      {centsPerKg !== null && line(t('price'), formatMoney(centsPerKg))}
      {line(t('amount'), amountCents === null ? t('pricePending') : formatMoney(amountCents), true)}
    </View>
  );
}

/** Asks for a weight, shows it back in large type, and saves only after a second press. */
export function WeightEntry({ title, supplier, sacksToGive = 0, onSaved, onBack }: {
  title: string;
  /** Left out when suppliers record their own leaf. */
  supplier?: { id: string; name: string };
  /** Set when the collector brought empty sacks for this supplier. */
  sacksToGive?: number;
  onSaved: () => void;
  onBack: () => void;
}) {
  const { t } = useTranslation();
  const { add } = useQueue();
  const [kg, setKg] = useState('');
  const [sackCount, setSackCount] = useState(1);
  const [sacksGiven, setSacksGiven] = useState(sacksToGive);
  const [checking, setChecking] = useState(false);
  const grams = readingInput.shape.grossGrams.safeParse(parseKg(kg)).data;

  if (checking && grams) {
    const save = () => {
      add({
        kind: 'reading',
        target: supplier?.id ?? 'me',
        name: supplier?.name ?? t('yourWeight'),
        body: { grossGrams: grams, sackCount, ...(supplier && { supplierId: supplier.id, sacksGiven }) },
      });
      onSaved();
    };
    return (
      <Screen
        title={t('checkWeight')}
        onBack={() => setChecking(false)}
        footer={
          <>
            <Button icon="check" label={t('yesSave')} onPress={save} />
            <Button tone="plain" icon="pencil" label={t('noChange')} onPress={() => setChecking(false)} />
          </>
        }
      >
        <Card>
          {supplier && (
            <T size="large" bold>
              {supplier.name}
            </T>
          )}
          <T size="huge" bold>
            {formatKg(grams)}
          </T>
          <T size="large">{`${t('sacks')}: ${sackCount}`}</T>
          {sacksToGive > 0 && <T size="large">{`${t('sacksGiven')}: ${sacksGiven}`}</T>}
        </Card>
      </Screen>
    );
  }
  return (
    <Screen title={title} onBack={onBack} footer={<Button icon="arrow-right" label={t('next')} disabled={!grams} onPress={() => setChecking(true)} />}>
      {/* Some phones offer a comma instead of a point. */}
      <Field big label={t('fullWeight')} keyboardType="decimal-pad" autoFocus maxLength={9} value={kg} onChangeText={(text) => setKg(text.replace(',', '.'))} />
      <Stepper label={t('sacks')} value={sackCount} onChange={setSackCount} />
      {sacksToGive > 0 && <Stepper label={t('sacksGiven')} value={sacksGiven} onChange={setSacksGiven} />}
    </Screen>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  line: { flexDirection: 'row', gap: 12, paddingVertical: 5 },
  strong: { borderTopWidth: 1, borderTopColor: colors.line },
});
