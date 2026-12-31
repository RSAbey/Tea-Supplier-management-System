import { assertWhole, type Grams } from './units.ts';

export const DEFAULT_TOLERANCE_GRAMS: Grams = 1000;

/** Gross weights of the same leaf, as read by each party. */
export interface Readings {
  supplierGrams?: Grams | null;
  collectorGrams?: Grams | null;
  factoryGrams: Grams;
}

/** The larger of a fixed weight and a share of the load (100 basis points = 1%). */
export interface Tolerance {
  grams: Grams;
  basisPoints: number;
}

export type ReconcileStatus =
  /** Every reading is the same. */
  | 'MATCHED'
  /** Readings differ within the tolerance: the average is proposed. */
  | 'WITHIN_TOLERANCE'
  /** Readings differ by more than the tolerance: staff choose, with a reason. */
  | 'MISMATCH'
  /** Only the factory weighed it, so there is nothing to compare against. */
  | 'SINGLE_READING';

export interface Reconciliation {
  status: ReconcileStatus;
  differenceGrams: Grams;
  toleranceGrams: Grams;
  /** Shown to factory staff, who confirm it. Null when they must decide. */
  proposedGrams: Grams | null;
}

/** Compares the readings for one delivery. It never settles a mismatch itself. */
export function reconcileWeights(
  readings: Readings,
  tolerance: Tolerance = { grams: DEFAULT_TOLERANCE_GRAMS, basisPoints: 0 },
): Reconciliation {
  const values = [readings.supplierGrams, readings.collectorGrams, readings.factoryGrams].filter(
    (value): value is Grams => value != null,
  );
  values.forEach((value) => assertWhole(value, 'Weight'));

  const highest = Math.max(...values);
  const differenceGrams = highest - Math.min(...values);
  const toleranceGrams = Math.max(
    tolerance.grams,
    Math.round((highest * tolerance.basisPoints) / 10_000),
  );
  const result = (status: ReconcileStatus, proposedGrams: Grams | null): Reconciliation => ({
    status,
    differenceGrams,
    toleranceGrams,
    proposedGrams,
  });

  if (values.length === 1) return result('SINGLE_READING', readings.factoryGrams);
  if (differenceGrams === 0) return result('MATCHED', readings.factoryGrams);
  if (differenceGrams > toleranceGrams) return result('MISMATCH', null);
  const average = Math.round(values.reduce((sum, value) => sum + value, 0) / values.length);
  return result('WITHIN_TOLERANCE', average);
}
