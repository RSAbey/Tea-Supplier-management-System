import { useTranslation } from 'react-i18next';
import { LANGUAGES, setLanguage } from '../lib/i18n.ts';

export function LanguagePicker() {
  const { i18n } = useTranslation();
  return (
    <div role="group" aria-label="භාෂාව / மொழி / Language" className="flex gap-2">
      {LANGUAGES.map(({ code, name }) => (
        <button
          key={code}
          type="button"
          lang={code}
          aria-pressed={i18n.language === code}
          onClick={() => setLanguage(code)}
          className="min-h-11 rounded-lg border border-line bg-surface px-4 font-semibold text-ink aria-pressed:border-primary aria-pressed:bg-tint aria-pressed:text-primary"
        >
          {name}
        </button>
      ))}
    </div>
  );
}
