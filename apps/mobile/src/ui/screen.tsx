import { useQueryClient } from '@tanstack/react-query';
import type { UserView } from '@tea/shared';
import { useEffect, useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { BackHandler, KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { api } from '../lib/api.ts';
import { LANGUAGES, setLanguage } from '../lib/i18n.ts';
import { setSession } from '../lib/session.ts';
import { useQueue } from '../lib/sync.ts';
import { stopTracking } from '../lib/tracking.ts';
import { colors } from './theme.ts';
import { Button, Card, Icon, Note, T } from './ui.tsx';

/** One screen: a title, the content, and the main button always in reach at the bottom. */
export function Screen({ title, onBack, footer, children }: { title: string; onBack?: () => void; footer?: ReactNode; children: ReactNode }) {
  const { t } = useTranslation();
  const insets = useSafeAreaInsets();
  useEffect(() => {
    if (!onBack || Platform.OS !== 'android') return;
    // The phone's own back button does the same as ours.
    const subscription = BackHandler.addEventListener('hardwareBackPress', () => {
      onBack();
      return true;
    });
    return () => subscription.remove();
  }, [onBack]);
  return (
    <KeyboardAvoidingView behavior="padding" style={[styles.page, { paddingTop: insets.top }]}>
      <View style={styles.header}>
        {onBack && (
          <Pressable role="button" onPress={onBack} style={styles.back}>
            <Icon name="arrow-left" color={colors.primary} />
            <T bold color={colors.primary}>
              {t('back')}
            </T>
          </Pressable>
        )}
        <T size="title" heading>
          {title}
        </T>
      </View>
      <ScrollView style={styles.page} contentContainerStyle={[styles.content, !footer && { paddingBottom: insets.bottom + 24 }]} keyboardShouldPersistTaps="handled">
        {children}
      </ScrollView>
      {footer && <View style={[styles.footer, { paddingBottom: insets.bottom + 14 }]}>{footer}</View>}
    </KeyboardAvoidingView>
  );
}

export function LanguagePicker() {
  const { i18n } = useTranslation();
  return (
    <View role="radiogroup" aria-label="භාෂාව / மொழி / Language" style={styles.languages}>
      {LANGUAGES.map(({ code, name }) => {
        const chosen = i18n.language === code;
        return (
          <Pressable key={code} role="radio" aria-checked={chosen} onPress={() => setLanguage(code)} style={[styles.language, chosen && styles.chosen]}>
            <T bold color={chosen ? colors.primary : colors.text} style={{ fontFamily: FONT_FOR[code] }}>
              {name}
            </T>
          </Pressable>
        );
      })}
    </View>
  );
}
const FONT_FOR = { si: 'NotoSansSinhala_700Bold', ta: 'NotoSansTamil_700Bold', en: 'NotoSans_700Bold' };

/** The first screen after signing in. Language and sign out are at the end, away from the daily work. */
export function Home({ user, footer, children }: { user: UserView; footer?: ReactNode; children: ReactNode }) {
  const { t } = useTranslation();
  const client = useQueryClient();
  const { waiting } = useQueue();
  const [leaving, setLeaving] = useState(false);
  const signOut = async () => {
    // Without signal the phone still forgets the person. The server ends the session when it expires.
    void api.post('/auth/sign-out').catch(() => {});
    await stopTracking();
    setSession(null);
    client.clear();
  };
  return (
    <Screen title={t('hello', { name: user.name })} footer={footer}>
      {children}
      <Card style={{ marginTop: 24 }}>
        <LanguagePicker />
        {leaving && waiting.length > 0 && <Note tone="warning">{t('signOutWaiting')}</Note>}
        <Button tone={leaving ? 'danger' : 'plain'} icon="logout" label={t('signOut')} onPress={() => (waiting.length > 0 && !leaving ? setLeaving(true) : void signOut())} />
      </Card>
    </Screen>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: colors.background },
  header: { paddingHorizontal: 18, paddingVertical: 10, gap: 4 },
  back: { flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 56, alignSelf: 'flex-start', paddingRight: 24 },
  content: { padding: 18, paddingTop: 6, gap: 18 },
  footer: { paddingHorizontal: 18, paddingTop: 14, gap: 12, borderTopWidth: 1, borderTopColor: colors.line, backgroundColor: colors.surface },
  languages: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  language: { flexGrow: 1, minHeight: 56, paddingHorizontal: 14, alignItems: 'center', justifyContent: 'center', borderRadius: 12, borderWidth: 1.5, borderColor: colors.line, backgroundColor: colors.surface },
  chosen: { borderColor: colors.primary, borderWidth: 2, backgroundColor: colors.tint },
});
