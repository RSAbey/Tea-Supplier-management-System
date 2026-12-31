import { useMutation, useQueryClient } from '@tanstack/react-query';
import type { LoginResult, UserView } from '@tea/shared';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Linking } from 'react-native';
import { api } from '../lib/api.ts';
import { brand } from '../lib/brand.ts';
import { RequestError } from '../lib/request.ts';
import { setSession, type SignedIn } from '../lib/session.ts';
import { LanguagePicker, Screen } from '../ui/screen.tsx';
import { colors } from '../ui/theme.ts';
import { Button, ErrorNote, Field, T } from '../ui/ui.tsx';

export function SignIn() {
  const { t } = useTranslation();
  const client = useQueryClient();
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const signIn = useMutation({
    mutationFn: () => api.post<LoginResult>('/auth/sign-in', { identifier, password, client: 'mobile' }),
    onSuccess: ({ user, token }) => {
      // Two people may share a phone, so nothing the last one saw may stay behind.
      client.clear();
      setSession({ user, token: token! });
    },
  });
  const ready = identifier.trim() !== '' && password !== '';
  const submit = () => ready && !signIn.isPending && signIn.mutate();
  return (
    <Screen title={brand.appName} footer={<Button icon="login" label={t('signIn')} disabled={!ready} busy={signIn.isPending} onPress={submit} />}>
      <LanguagePicker />
      <Field label={t('mobileOrMember')} autoComplete="username" value={identifier} onChangeText={setIdentifier} />
      <Field secret label={t('password')} hint={t('firstTime')} autoComplete="current-password" value={password} onChangeText={setPassword} onSubmitEditing={submit} />
      <ErrorNote error={signIn.error} />
      <T color={colors.textMuted}>{t('forgot')}</T>
      <Button tone="plain" icon="phone" label={t('callFactory')} onPress={() => void Linking.openURL(`tel:${brand.phone}`)} />
    </Screen>
  );
}

export function NewPassword({ session }: { session: SignedIn }) {
  const { t } = useTranslation();
  const [currentPassword, setCurrent] = useState('');
  const [newPassword, setNew] = useState('');
  const save = useMutation({
    mutationFn: () => api.post<UserView>('/auth/password', { currentPassword, newPassword }),
    onSuccess: (user) => setSession({ ...session, user }),
  });
  const tooShort = save.error instanceof RequestError && 'newPassword' in save.error.fields;
  return (
    <Screen
      title={t('chooseNewPassword')}
      onBack={() => setSession(null)}
      footer={<Button icon="check" label={t('savePassword')} disabled={!currentPassword || !newPassword} busy={save.isPending} onPress={() => save.mutate()} />}
    >
      <T>{t('whyNewPassword')}</T>
      <Field secret label={t('currentPassword')} autoComplete="current-password" value={currentPassword} onChangeText={setCurrent} />
      <Field secret label={t('newPassword')} hint={t('passwordHint')} error={tooShort ? t('passwordHint') : undefined} autoComplete="new-password" value={newPassword} onChangeText={setNew} />
      <ErrorNote error={save.error} />
    </Screen>
  );
}
