import { AlertTriangle, CheckCircle2, Clock, Scale } from 'lucide-react';
import { useEffect, useId, useRef, useState, type ButtonHTMLAttributes, type InputHTMLAttributes, type ReactNode } from 'react';
import type { DeliveryStatus } from '@tea/shared';
import { useTranslation } from 'react-i18next';
import { RequestError } from '../lib/api.ts';

type Tone = 'primary' | 'plain' | 'danger';
const TONES: Record<Tone, string> = {
  primary: 'bg-primary text-on-primary hover:brightness-110',
  plain: 'border border-line bg-surface text-ink hover:bg-tint',
  danger: 'border border-danger bg-surface text-danger hover:bg-danger/5',
};

export function Button({
  tone = 'primary',
  large = false,
  className = '',
  type = 'button',
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & { tone?: Tone; large?: boolean }) {
  const size = large ? 'min-h-14 w-full px-6 py-3 text-xl leading-snug' : 'min-h-11 px-4 text-base';
  return (
    <button
      type={type}
      className={`inline-flex items-center justify-center gap-2 rounded-lg font-semibold disabled:opacity-50 ${size} ${TONES[tone]} ${className}`}
      {...props}
    />
  );
}

export const inputClass =
  'min-h-11 w-full rounded-lg border border-muted/60 bg-surface px-3 text-base aria-invalid:border-danger aria-invalid:border-2';

export function Field({
  label,
  hint,
  error,
  className = '',
  ...props
}: InputHTMLAttributes<HTMLInputElement> & { label: string; hint?: string | undefined; error?: string | undefined }) {
  const id = useId();
  const note = error ?? hint;
  return (
    <div>
      <label htmlFor={id} className="mb-1 block font-medium">
        {label}
      </label>
      <input
        id={id}
        className={`${inputClass} ${className}`}
        aria-invalid={error ? true : undefined}
        aria-describedby={note ? `${id}-note` : undefined}
        {...props}
      />
      {note && (
        <p id={`${id}-note`} className={`mt-1 text-sm ${error ? 'font-medium text-danger' : 'text-muted'}`}>
          {note}
        </p>
      )}
    </div>
  );
}

export function SelectField({
  label,
  value,
  onChange,
  children,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  children: ReactNode;
}) {
  const id = useId();
  return (
    <div>
      <label htmlFor={id} className="mb-1 block font-medium">
        {label}
      </label>
      <select id={id} className={inputClass} value={value} onChange={(e) => onChange(e.target.value)}>
        {children}
      </select>
    </div>
  );
}

export const Card = ({ children, className = '' }: { children: ReactNode; className?: string }) => (
  <section className={`rounded-xl border border-line bg-surface p-5 ${className}`}>{children}</section>
);

export function PageTitle({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <header className="mb-5 flex flex-wrap items-center justify-between gap-3">
      <h1 className="text-2xl font-bold">{title}</h1>
      {children && <div className="flex gap-2">{children}</div>}
    </header>
  );
}

export function ErrorNote({ error }: { error: unknown }) {
  const { t } = useTranslation();
  if (!error) return null;
  const code = error instanceof RequestError ? error.code : 'SERVER_ERROR';
  return (
    <p role="alert" className="flex items-start gap-2 rounded-lg border border-danger bg-danger/5 p-3 font-medium text-danger">
      <AlertTriangle aria-hidden className="mt-0.5 size-5 shrink-0" />
      {t(`error.${code}`)}
    </p>
  );
}

export const fieldErrors = (error: unknown): Record<string, string> =>
  error instanceof RequestError ? error.fields : {};

export const Done = ({ children }: { children: ReactNode }) => (
  <p role="status" className="flex items-start gap-2 rounded-lg border border-primary bg-tint p-3 font-medium text-primary">
    <CheckCircle2 aria-hidden className="mt-0.5 size-5 shrink-0" />
    <span>{children}</span>
  </p>
);

export function Loading() {
  const { t } = useTranslation();
  return <p className="p-6 text-muted">{t('loading')}</p>;
}

const STATUS = {
  REPORTED: { icon: Clock, key: 'statusReported', style: 'bg-warning/25 text-ink' },
  WEIGHED: { icon: Scale, key: 'statusWeighed', style: 'bg-info/10 text-info' },
  CONFIRMED: { icon: CheckCircle2, key: 'statusConfirmed', style: 'bg-tint text-primary' },
} as const;

export function StatusChip({ status }: { status: DeliveryStatus }) {
  const { t } = useTranslation();
  const { icon: Icon, key, style } = STATUS[status];
  return (
    <span className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-sm font-semibold ${style}`}>
      <Icon aria-hidden className="size-4 shrink-0" />
      {t(key)}
    </span>
  );
}

export const Mismatch = () => (
  <span className="inline-flex items-center gap-1.5 rounded-full bg-danger/10 px-3 py-1 text-sm font-semibold text-danger">
    <AlertTriangle aria-hidden className="size-4 shrink-0" />
    Weights differ
  </span>
);

/** The browser's own dialog, which keeps focus inside and closes with Escape. */
export function Dialog({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  // Children wait until the dialog is visible, because a map measures its space when it starts.
  const [shown, setShown] = useState(false);
  useEffect(() => {
    if (!ref.current?.open) ref.current?.showModal();
    // oxlint-disable-next-line react/set-state-in-effect -- must follow showModal()
    setShown(true);
  }, []);
  return (
    <dialog
      ref={ref}
      aria-labelledby={titleId}
      onClose={onClose}
      className="m-auto max-h-[92vh] w-[min(46rem,94vw)] rounded-xl bg-surface p-6 text-ink backdrop:bg-black/50"
    >
      <h2 id={titleId} className="mb-4 text-xl font-bold">
        {title}
      </h2>
      {shown && children}
    </dialog>
  );
}

export function Table({ head, children }: { head: string[]; children: ReactNode }) {
  return (
    <div className="overflow-x-auto rounded-xl border border-line bg-surface">
      <table className="w-full text-left">
        <thead className="border-b border-line bg-page text-sm text-muted">
          <tr>
            {head.map((label) => (
              <th key={label} scope="col" className="px-4 py-3 font-semibold">
                {label}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-line [&_td]:px-4 [&_td]:py-3">{children}</tbody>
      </table>
    </div>
  );
}

export const Empty = ({ children }: { children: ReactNode }) => (
  <p className="rounded-xl border border-dashed border-line p-8 text-center text-muted">{children}</p>
);
