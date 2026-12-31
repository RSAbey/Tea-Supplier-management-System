import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import type { DeliveryStatus } from '@tea/shared';
import { useState, type ComponentProps, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { ActivityIndicator, Pressable, StyleSheet, Text, TextInput, View, type StyleProp, type TextInputProps, type TextStyle, type ViewStyle } from 'react-native';
import { RequestError } from '../lib/request.ts';
import { colors, useFont } from './theme.ts';

export type IconName = ComponentProps<typeof MaterialCommunityIcons>['name'];
export const Icon = ({ name, size = 28, color = colors.text }: { name: IconName; size?: number; color?: string }) => (
  <MaterialCommunityIcons name={name} size={size} color={color} aria-hidden />
);

const SIZES = { small: 16, body: 18, large: 21, title: 26, number: 36, huge: 52 } as const;
interface TextProps {
  children: ReactNode;
  size?: keyof typeof SIZES;
  bold?: boolean;
  color?: string;
  heading?: boolean;
  style?: StyleProp<TextStyle>;
}
export function T({ children, size = 'body', bold = false, color = colors.text, heading = false, style }: TextProps) {
  const font = useFont();
  const fontSize = SIZES[size];
  return (
    <Text
      {...(heading && { role: 'heading' })}
      // Sinhala and Tamil letters are tall, so the lines need room.
      style={[{ fontFamily: bold || heading ? font.bold : font.regular, fontSize, lineHeight: Math.round(fontSize * 1.45), color }, style]}
    >
      {children}
    </Text>
  );
}

const TONES = {
  primary: { box: { backgroundColor: colors.primary }, text: colors.onPrimary },
  plain: { box: { backgroundColor: colors.surface, borderColor: colors.primary, borderWidth: 1.5 }, text: colors.primary },
  danger: { box: { backgroundColor: colors.surface, borderColor: colors.danger, borderWidth: 1.5 }, text: colors.danger },
} as const;

export function Button({ label, icon, tone = 'primary', busy = false, disabled = false, onPress, style }: {
  label: string;
  icon?: IconName;
  tone?: keyof typeof TONES;
  /** Shows that something is happening, and stops a second press. */
  busy?: boolean;
  disabled?: boolean;
  onPress: () => void;
  style?: StyleProp<ViewStyle>;
}) {
  const { box, text } = TONES[tone];
  const off = disabled || busy;
  return (
    <Pressable
      role="button"
      aria-label={label}
      aria-disabled={off}
      aria-busy={busy}
      disabled={off}
      onPress={onPress}
      style={({ pressed }) => [styles.button, box, { opacity: disabled ? 0.45 : pressed ? 0.75 : 1 }, style]}
    >
      {busy ? <ActivityIndicator color={text} /> : icon && <Icon name={icon} color={text} />}
      <T size="large" bold color={text} style={styles.buttonText}>
        {label}
      </T>
    </Pressable>
  );
}

export function Field({ label, hint, error, big = false, secret = false, ...input }: Omit<TextInputProps, 'style'> & {
  label: string;
  hint?: string | undefined;
  error?: string | undefined;
  big?: boolean;
  secret?: boolean;
}) {
  const { t } = useTranslation();
  const font = useFont();
  const [shown, setShown] = useState(false);
  const note = error ?? hint;
  return (
    <View style={styles.field}>
      <T bold>{label}</T>
      <View style={[styles.input, error !== undefined && { borderColor: colors.danger, borderWidth: 2 }]}>
        <TextInput
          aria-label={label}
          accessibilityHint={note}
          autoCapitalize="none"
          autoCorrect={false}
          secureTextEntry={secret && !shown}
          style={[styles.typed, { fontFamily: big ? font.bold : font.regular, fontSize: big ? 36 : 21 }]}
          {...input}
        />
        {secret && (
          <Pressable role="button" aria-label={t('showPassword')} aria-pressed={shown} onPress={() => setShown(!shown)} style={styles.eye}>
            <Icon name={shown ? 'eye-off' : 'eye'} color={colors.textMuted} />
          </Pressable>
        )}
      </View>
      {note !== undefined && (
        <T size="small" color={error === undefined ? colors.textMuted : colors.danger}>
          {note}
        </T>
      )}
    </View>
  );
}

/** Whole numbers are set with two large buttons, so no keyboard is needed. */
export function Stepper({ label, value, onChange, max = 99 }: { label: string; value: number; onChange: (value: number) => void; max?: number }) {
  const step = (by: number, icon: IconName) => {
    const next = value + by;
    const off = next < 0 || next > max;
    return (
      <Pressable role="button" aria-label={`${label}: ${by > 0 ? '+1' : '−1'}`} aria-disabled={off} disabled={off} onPress={() => onChange(next)} style={({ pressed }) => [styles.step, { opacity: off ? 0.35 : pressed ? 0.7 : 1 }]}>
        <Icon name={icon} size={36} color={colors.primary} />
      </Pressable>
    );
  };
  return (
    <View style={styles.field}>
      <T bold>{label}</T>
      <View style={styles.stepper}>
        {step(-1, 'minus')}
        <T size="huge" bold>
          {value}
        </T>
        {step(1, 'plus')}
      </View>
    </View>
  );
}

export function Choice({ label, chosen, onPress, style }: { label: string; chosen: boolean; onPress: () => void; style?: StyleProp<ViewStyle> }) {
  return (
    <Pressable role="radio" aria-label={label} aria-checked={chosen} onPress={onPress} style={[styles.choice, chosen && styles.chosen, style]}>
      <Icon name={chosen ? 'radiobox-marked' : 'radiobox-blank'} color={chosen ? colors.primary : colors.textMuted} />
      <T bold={chosen} style={styles.fill}>
        {label}
      </T>
    </Pressable>
  );
}

export const Card = ({ children, style }: { children: ReactNode; style?: StyleProp<ViewStyle> }) => <View style={[styles.card, style]}>{children}</View>;

const NOTES = {
  done: { icon: 'check-circle', color: colors.primary, back: colors.tint },
  info: { icon: 'information', color: colors.info, back: colors.surface },
  warning: { icon: 'alert', color: colors.text, back: colors.warningTint },
  error: { icon: 'alert-circle', color: colors.danger, back: colors.dangerTint },
} as const;
export function Note({ tone, icon, children }: { tone: keyof typeof NOTES; icon?: IconName; children: ReactNode }) {
  const note = NOTES[tone];
  return (
    <View role={tone === 'error' ? 'alert' : 'status'} style={[styles.note, { borderColor: tone === 'warning' ? colors.warning : note.color, backgroundColor: note.back }]}>
      <Icon name={icon ?? note.icon} color={note.color} />
      <T bold color={note.color} style={styles.fill}>
        {children}
      </T>
    </View>
  );
}

export function ErrorNote({ error }: { error: unknown }) {
  const { t } = useTranslation();
  if (!error) return null;
  return <Note tone="error">{t(`error.${error instanceof RequestError ? error.code : 'SERVER_ERROR'}`)}</Note>;
}

export function Loading() {
  const { t } = useTranslation();
  return (
    <View aria-label={t('loading')} style={{ padding: 24 }}>
      <ActivityIndicator size="large" color={colors.primary} />
    </View>
  );
}

const STATUS = {
  REPORTED: { icon: 'clock-outline', key: 'statusReported', back: colors.warningTint, color: colors.text },
  WEIGHED: { icon: 'scale', key: 'statusWeighed', back: colors.tint, color: colors.info },
  CONFIRMED: { icon: 'check-circle', key: 'statusConfirmed', back: colors.tint, color: colors.primary },
} as const;
export function StatusChip({ status }: { status: DeliveryStatus }) {
  const { t } = useTranslation();
  const { icon, key, back, color } = STATUS[status];
  return (
    <View style={[styles.chip, { backgroundColor: back }]}>
      <Icon name={icon} size={20} color={color} />
      <T size="small" bold color={color}>
        {t(key)}
      </T>
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  button: { minHeight: 60, borderRadius: 12, paddingHorizontal: 18, paddingVertical: 10, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 12 },
  buttonText: { flexShrink: 1, textAlign: 'center' },
  field: { gap: 8 },
  input: { flexDirection: 'row', alignItems: 'center', borderWidth: 1.5, borderColor: colors.textMuted, borderRadius: 12, backgroundColor: colors.surface },
  typed: { flex: 1, minWidth: 0, minHeight: 60, paddingHorizontal: 16, paddingVertical: 8, color: colors.text },
  eye: { width: 60, height: 60, alignItems: 'center', justifyContent: 'center' },
  stepper: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  step: { width: 76, height: 68, borderRadius: 12, borderWidth: 1.5, borderColor: colors.primary, backgroundColor: colors.surface, alignItems: 'center', justifyContent: 'center' },
  choice: { minHeight: 60, flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 14, paddingVertical: 8, borderRadius: 12, borderWidth: 2, borderColor: colors.line, backgroundColor: colors.surface },
  chosen: { borderColor: colors.primary, backgroundColor: colors.tint },
  card: { backgroundColor: colors.surface, borderRadius: 16, borderWidth: 1, borderColor: colors.line, padding: 18, gap: 14 },
  note: { flexDirection: 'row', alignItems: 'center', gap: 12, borderWidth: 1.5, borderRadius: 12, padding: 14 },
  chip: { flexDirection: 'row', alignItems: 'center', gap: 6, borderRadius: 99, paddingHorizontal: 12, paddingVertical: 4 },
});
