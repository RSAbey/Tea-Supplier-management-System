/** Parts shared by the simple pages for suppliers and collectors. */
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { formatKg, parseKg } from '@tea/shared';
import type { DeliveryView, Page, UserView } from '@tea/shared';
import { ArrowLeft, LogOut } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { api } from '../lib/api.ts';
import { useSetMe } from '../lib/session.ts';
import { LanguagePicker } from '../ui/language.tsx';
import { UnreadMessages } from '../ui/notices.tsx';
import { Button, ErrorNote, Field } from '../ui/ui.tsx';

export function Shell({ me, children }: { me: UserView; children: ReactNode }) {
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
      <UnreadMessages />
      <main className="flex flex-col gap-5">{children}</main>
    </div>
  );
}

export const useDeliveries = (from?: string) =>
  useQuery({ queryKey: ['deliveries', from], queryFn: () => api.get<Page<DeliveryView>>('/deliveries', { from, limit: 100 }) });

/** Asks for a weight, shows it back in large type, and saves only after a second tap. */
export function WeightForm(props: {
  supplierId?: string;
  /** Set when the collector brought empty sacks for this supplier. */
  sacksToGive?: number;
  onSaved: () => void;
  onCancel: () => void;
}) {
  const { t } = useTranslation();
  const client = useQueryClient();
  const [kg, setKg] = useState('');
  const [sacks, setSacks] = useState('1');
  const { supplierId, sacksToGive = 0, onSaved, onCancel } = props;
  const [given, setGiven] = useState(String(sacksToGive));
  const [checking, setChecking] = useState(false);
  // One key per entry: trying again after a lost connection does not record it twice.
  const [key, setKey] = useState(() => crypto.randomUUID());
  const grams = parseKg(kg);
  const sackCount = /^\d{1,3}$/.test(sacks) ? Number(sacks) : null;
  const sacksGiven = /^\d{1,3}$/.test(given) ? Number(given) : null;
  const save = useMutation({
    mutationFn: () =>
      api.post(
        '/deliveries/readings',
        { supplierId, grossGrams: grams, sackCount, ...(supplierId && { sacksGiven }) },
        { 'Idempotency-Key': key },
      ),
    onSuccess: async () => {
      await Promise.all([
        client.invalidateQueries({ queryKey: ['deliveries'] }),
        client.invalidateQueries({ queryKey: ['trip'] }),
      ]);
      onSaved();
    },
  });

  if (checking && grams !== null && sackCount !== null && sacksGiven !== null) {
    return (
      <div className="flex flex-col gap-4">
        <h2 className="text-xl font-bold">{t('checkWeight')}</h2>
        <p className="text-4xl font-bold tabular-nums">{formatKg(grams)}</p>
        <p>
          {t('sacks')}: <strong>{sackCount}</strong>
        </p>
        {sacksToGive > 0 && (
          <p>
            {t('sacksGiven')}: <strong>{sacksGiven}</strong>
          </p>
        )}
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
      {sacksToGive > 0 && (
        <Field label={t('sacksGiven')} className="min-h-16 text-3xl font-bold" inputMode="numeric" value={given} onChange={(e) => setGiven(e.target.value)} />
      )}
      <Button type="submit" large disabled={!grams || sackCount === null || sacksGiven === null}>
        {t('next')}
      </Button>
      <Button tone="plain" large onClick={onCancel}>
        <ArrowLeft aria-hidden className="size-6" />
        {t('back')}
      </Button>
    </form>
  );
}
