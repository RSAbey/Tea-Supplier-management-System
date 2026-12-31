import { en, si, ta } from '@tea/shared';
import i18n from 'i18next';
import { initReactI18next } from 'react-i18next';
import { brand } from './brand.ts';

export const LANGUAGES = [
  { code: 'si', name: 'සිංහල' },
  { code: 'ta', name: 'தமிழ்' },
  { code: 'en', name: 'English' },
] as const;

const KEY = 'language';

export function startTranslations(): void {
  const language = localStorage.getItem(KEY) ?? brand.defaultLanguage;
  document.documentElement.lang = language;
  void i18n.use(initReactI18next).init({
    resources: { en: { translation: en }, si: { translation: si }, ta: { translation: ta } },
    lng: language,
    fallbackLng: 'en',
    interpolation: { escapeValue: false },
    initAsync: false,
  });
}

export function setLanguage(code: string): void {
  localStorage.setItem(KEY, code);
  document.documentElement.lang = code;
  void i18n.changeLanguage(code);
}
