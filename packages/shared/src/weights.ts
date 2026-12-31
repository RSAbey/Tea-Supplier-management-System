import { assertWhole, leafValue, type Cents, type Grams } from './units.ts';

/** Weight assumed for one empty sack. An admin can change it for each factory. */
export const DEFAULT_SACK_WEIGHT_GRAMS: Grams = 1500;

/** A deduction is typed either as a weight or as a share of the leaf (500 = 5%). */
export type Deduction = { grams: Grams } | { basisPoints: number };

export interface WeightInput {
  grossGrams: Grams;
  sackCount: number;
  sackWeightGrams: Grams;
  water: Deduction;
  unfit: Deduction;
}

export interface WeightBreakdown {
  grossGrams: Grams;
  sackCount: number;
  sackTotalGrams: Grams;
  waterGrams: Grams;
  unfitGrams: Grams;
  netGrams: Grams;
}

export class WeightError extends Error {
  override name = 'WeightError';
}

function deductionGrams(deduction: Deduction, baseGrams: Grams, label: string): Grams {
  if ('grams' in deduction) {
    assertWhole(deduction.grams, label);
    return deduction.grams;
  }
  assertWhole(deduction.basisPoints, label);
  return Math.round((baseGrams * deduction.basisPoints) / 10_000);
}

/** Works out the net leaf weight and keeps every step, so a supplier can see why. */
export function calculateNetWeight(input: WeightInput): WeightBreakdown {
  assertWhole(input.grossGrams, 'Gross weight');
  assertWhole(input.sackCount, 'Sack count');
  assertWhole(input.sackWeightGrams, 'Sack weight');

  const sackTotalGrams = input.sackCount * input.sackWeightGrams;
  const baseGrams = input.grossGrams - sackTotalGrams;
  const waterGrams = deductionGrams(input.water, Math.max(0, baseGrams), 'Water');
  const unfitGrams = deductionGrams(input.unfit, Math.max(0, baseGrams), 'Unfit leaf');
  const netGrams = baseGrams - waterGrams - unfitGrams;
  // Never clamp to zero: a negative result means something was typed wrongly.
  if (netGrams < 0) throw new WeightError('Deductions are more than the gross weight');

  return {
    grossGrams: input.grossGrams,
    sackCount: input.sackCount,
    sackTotalGrams,
    waterGrams,
    unfitGrams,
    netGrams,
  };
}

export const deliveryAmount = (weights: WeightBreakdown, centsPerKg: Cents): Cents =>
  leafValue(weights.netGrams, centsPerKg);
