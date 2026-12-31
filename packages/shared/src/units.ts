/**
 * Weights are whole grams and money is whole cents everywhere in the system.
 * Floating-point kilograms and rupees drift when hundreds of collections are
 * added up on a monthly bill, so they exist only at the edges (input, display).
 */
export type Grams = number;
export type Cents = number;

function toScaled(value: number, scale: number, label: string): number {
  if (!Number.isFinite(value)) throw new RangeError(`${label} must be a number`);
  // toPrecision removes binary noise first, so 1.005 kg is 1005 g, not 1004.
  return Math.round(Number((value * scale).toPrecision(15)));
}

export const kgToGrams = (kg: number): Grams => toScaled(kg, 1000, 'Weight');
export const gramsToKg = (grams: Grams): number => grams / 1000;
export const rupeesToCents = (rupees: number): Cents => toScaled(rupees, 100, 'Amount');
export const centsToRupees = (cents: Cents): number => cents / 100;

/** Value of a weight of leaf at a price per kilogram, to the nearest cent. */
export function leafValue(netGrams: Grams, pricePerKgCents: Cents): Cents {
  assertWhole(netGrams, 'Net weight');
  assertWhole(pricePerKgCents, 'Price');
  return Math.round((netGrams * pricePerKgCents) / 1000);
}

export function assertWhole(value: number, label: string): void {
  if (!Number.isSafeInteger(value) || value < 0) {
    throw new RangeError(`${label} must be a whole number of zero or more`);
  }
}

/** Reads a typed weight such as "42.5" as grams, or null when it is not a weight. */
export function parseKg(text: string): Grams | null {
  const value = text.trim();
  return /^\d{1,5}(\.\d{1,3})?$/.test(value) ? kgToGrams(Number(value)) : null;
}

export const formatKg = (grams: Grams): string =>
  `${gramsToKg(grams).toLocaleString('en-LK', { minimumFractionDigits: 1, maximumFractionDigits: 3 })} kg`;

export const formatMoney = (cents: Cents): string =>
  `Rs ${centsToRupees(cents).toLocaleString('en-LK', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
