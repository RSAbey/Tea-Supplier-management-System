import { useMutation } from '@tanstack/react-query';
import type { LoginResult, UserView } from '@tea/shared';
import { Leaf, Phone } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { api } from '../lib/api.ts';
import { brand } from '../lib/brand.ts';
import { useSetMe } from '../lib/session.ts';
import { LanguagePicker } from '../ui/language.tsx';
import { Button, ErrorNote, Field, fieldErrors } from '../ui/ui.tsx';

function Entrance({ title, children }: { title: string; children: ReactNode }) {
  return (
    <main className="mx-auto flex min-h-screen max-w-md flex-col justify-center gap-6 p-5">
      <div className="flex items-center gap-3 text-primary">
        <Leaf aria-hidden className="size-9" />
        <span className="text-xl font-bold">{brand.appName}</span>
      </div>
      <LanguagePicker />
      <h1 className="text-2xl font-bold">{title}</h1>
      {children}
    </main>
  );
}

const big = 'min-h-14 text-xl';

export function SignIn() {
  const { t } = useTranslation();
  const setMe = useSetMe();
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const signIn = useMutation({
    mutationFn: () => api.post<LoginResult>('/auth/sign-in', { identifier, password, client: 'web' }),
    onSuccess: ({ user }) => setMe(user),
  });
  return (
    <Entrance title={t('signIn')}>
      <form
        className="flex flex-col gap-5"
        onSubmit={(event) => {
          event.preventDefault();
          signIn.mutate();
        }}
      >
        <Field label={t('mobileOrMember')} className={big} autoComplete="username" required value={identifier} onChange={(e) => setIdentifier(e.target.value)} />
        <Field label={t('password')} hint={t('firstTime')} className={big} type="password" autoComplete="current-password" required value={password} onChange={(e) => setPassword(e.target.value)} />
        <ErrorNote error={signIn.error} />
        <Button type="submit" large disabled={signIn.isPending}>
          {t('signIn')}
        </Button>
      </form>
      <div className="text-muted">
        <p>{t('forgot')}</p>
        <a href={`tel:${brand.phone}`} className="mt-2 inline-flex min-h-11 items-center gap-2 font-semibold text-primary underline">
          <Phone aria-hidden className="size-5" />
          {t('callFactory')}
        </a>
      </div>
    </Entrance>
  );
}

export function NewPassword() {
  const { t } = useTranslation();
  const setMe = useSetMe();
  const [currentPassword, setCurrent] = useState('');
  const [newPassword, setNew] = useState('');
  const save = useMutation({
    mutationFn: () => api.post<UserView>('/auth/password', { currentPassword, newPassword }),
    onSuccess: setMe,
  });
  return (
    <Entrance title={t('chooseNewPassword')}>
      <p>{t('whyNewPassword')}</p>
      <form
        className="flex flex-col gap-5"
        onSubmit={(event) => {
          event.preventDefault();
          save.mutate();
        }}
      >
        <Field label={t('currentPassword')} className={big} type="password" autoComplete="current-password" required value={currentPassword} onChange={(e) => setCurrent(e.target.value)} />
        <Field
          label={t('newPassword')}
          hint={t('passwordHint')}
          error={fieldErrors(save.error)['newPassword'] && t('passwordHint')}
          className={big}
          type="password"
          autoComplete="new-password"
          required
          value={newPassword}
          onChange={(e) => setNew(e.target.value)}
        />
        <ErrorNote error={save.error} />
        <Button type="submit" large disabled={save.isPending}>
          {t('savePassword')}
        </Button>
      </form>
    </Entrance>
  );
}
