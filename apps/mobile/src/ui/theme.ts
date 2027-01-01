import { useTranslation } from 'react-i18next';
import { brand } from '../lib/brand.ts';

const c = brand.colors;
/** Hex colour with transparency, from 0 to 1. */
const fade = (hex: string, alpha: number) => hex + Math.round(alpha * 255).toString(16).padStart(2, '0');

export const colors = {
  ...c,
  line: fade(c.textMuted, 0.35),
  tint: fade(c.primary, 0.09),
  warningTint: fade(c.warning, 0.22),
  dangerTint: fade(c.danger, 0.07),
};

/** One font for each script. The Sinhala and Tamil fonts also hold the Latin letters and digits. */
const FONTS = { si: 'NotoSansSinhala', ta: 'NotoSansTamil', en: 'NotoSans' } as const;
export function useFont(): { regular: string; bold: string } {
  const { i18n } = useTranslation();
  const name = FONTS[i18n.language as keyof typeof FONTS] ?? FONTS.en;
  return { regular: `${name}_400Regular`, bold: `${name}_700Bold` };
}
