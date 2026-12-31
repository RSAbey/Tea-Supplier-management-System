import { parseKg, type Deduction } from '@tea/shared';
import { useId } from 'react';
import { Field, inputClass } from './ui.tsx';

export interface WeightText {
  kg: string;
  sacks: string;
  water: string;
  waterUnit: 'kg' | '%';
  unfit: string;
  unfitUnit: 'kg' | '%';
}
export const emptyWeight: WeightText = { kg: '', sacks: '1', water: '0', waterUnit: '%', unfit: '0', unfitUnit: 'kg' };

function parseDeduction(text: string, unit: 'kg' | '%'): Deduction | null {
  if (unit === 'kg') {
    const grams = parseKg(text);
    return grams === null ? null : { grams };
  }
  if (!/^\d{1,3}(\.\d{1,2})?$/.test(text.trim())) return null;
  const basisPoints = Math.round(Number(text) * 100);
  return basisPoints <= 10_000 ? { basisPoints } : null;
}

/** The request body, or null while something is missing or not a number. */
export function parseWeight(text: WeightText) {
  const grossGrams = parseKg(text.kg);
  const water = parseDeduction(text.water, text.waterUnit);
  const unfit = parseDeduction(text.unfit, text.unfitUnit);
  if (!grossGrams || !water || !unfit || !/^\d{1,3}$/.test(text.sacks.trim())) return null;
  return { grossGrams, sackCount: Number(text.sacks), water, unfit };
}

function DeductionField(props: {
  label: string;
  value: string;
  unit: 'kg' | '%';
  onChange: (value: string, unit: 'kg' | '%') => void;
}) {
  const id = useId();
  return (
    <div>
      <label htmlFor={id} className="mb-1 block font-medium">
        {props.label}
      </label>
      <div className="flex gap-2">
        <input id={id} inputMode="decimal" className={inputClass} value={props.value} onFocus={(e) => e.target.select()} onChange={(e) => props.onChange(e.target.value, props.unit)} />
        <select aria-label={`${props.label} unit`} className={`${inputClass} w-20`} value={props.unit} onChange={(e) => props.onChange(props.value, e.target.value as 'kg' | '%')}>
          <option>%</option>
          <option>kg</option>
        </select>
      </div>
    </div>
  );
}

export function WeightFields({ value, onChange, autoFocus = false }: { value: WeightText; onChange: (value: WeightText) => void; autoFocus?: boolean }) {
  const set = (change: Partial<WeightText>) => onChange({ ...value, ...change });
  return (
    <div className="grid gap-4 sm:grid-cols-2">
      <Field label="Full weight with sacks (kg)" inputMode="decimal" autoFocus={autoFocus} className="min-h-14 text-2xl font-bold" value={value.kg} onChange={(e) => set({ kg: e.target.value })} />
      <Field label="Number of sacks" inputMode="numeric" className="min-h-14 text-2xl font-bold" value={value.sacks} onFocus={(e) => e.target.select()} onChange={(e) => set({ sacks: e.target.value })} />
      <DeductionField label="Water" value={value.water} unit={value.waterUnit} onChange={(water, waterUnit) => set({ water, waterUnit })} />
      <DeductionField label="Unfit leaf" value={value.unfit} unit={value.unfitUnit} onChange={(unfit, unfitUnit) => set({ unfit, unfitUnit })} />
    </div>
  );
}
