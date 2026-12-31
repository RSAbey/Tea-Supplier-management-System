import { describe, expect, it } from 'vitest';
import {
  calculateNetWeight,
  colomboDay,
  colomboTime,
  deliveryAmount,
  distanceToRoute,
  formatKg,
  formatMoney,
  kgToGrams,
  leafValue,
  normaliseMobile,
  parseKg,
  normaliseNic,
  reconcileWeights,
  rupeesToCents,
  WeightError,
} from './index.ts';

describe('units', () => {
  it('converts without floating-point drift', () => {
    expect(kgToGrams(1.005)).toBe(1005);
    expect(kgToGrams(0.1 + 0.2)).toBe(300);
    expect(rupeesToCents(1.005)).toBe(101);
    expect(() => kgToGrams(Number.NaN)).toThrow(RangeError);
  });
  it('values leaf to the nearest cent', () => {
    expect(leafValue(24_350, 21_050)).toBe(512_568); // 24.35 kg at Rs 210.50
    expect(() => leafValue(-1, 100)).toThrow(RangeError);
  });
});

describe('NIC', () => {
  it('gives an old card and its new form the same identity', () => {
    expect(normaliseNic('853400937v')).toBe('198534000937');
    expect(normaliseNic('1985 3400 0937')).toBe('198534000937');
  });
  it('accepts the +500 day used on women\'s cards', () => {
    expect(normaliseNic('855010937X')).toBe('198550100937');
  });
  it.each(['', '85340093V', '853400937', '850000937V', '854000937V', '858670937V', '218534000937'])(
    'rejects %s',
    (nic) => expect(normaliseNic(nic)).toBeNull(),
  );
});

describe('mobile number', () => {
  it.each(['0771234567', '77 123 4567', '+94 77-123-4567', '0094771234567'])('accepts %s', (n) =>
    expect(normaliseMobile(n)).toBe('+94771234567'),
  );
  it.each(['0412282255', '077123456', '+1771234567', ''])('rejects %s', (n) =>
    expect(normaliseMobile(n)).toBeNull(),
  );
});

describe('net weight', () => {
  const base = {
    grossGrams: 42_000,
    sackCount: 2,
    sackWeightGrams: 1500,
    water: { basisPoints: 500 },
    unfit: { grams: 500 },
  };
  it('matches the worked example in the specification', () => {
    const weights = calculateNetWeight(base);
    expect(weights).toMatchObject({
      sackTotalGrams: 3000,
      waterGrams: 1950,
      unfitGrams: 500,
      netGrams: 36_550,
    });
    expect(deliveryAmount(weights, 20_000)).toBe(731_000);
  });
  it('allows a net weight of zero but refuses less', () => {
    const wet = { ...base, water: { grams: 38_500 } };
    expect(calculateNetWeight(wet).netGrams).toBe(0);
    expect(() => calculateNetWeight({ ...wet, grossGrams: 41_999 })).toThrow(WeightError);
    expect(() => calculateNetWeight({ ...base, grossGrams: 1000 })).toThrow(WeightError);
  });
});

describe('comparing the three readings', () => {
  const readings = { supplierGrams: 20_000, collectorGrams: 19_600, factoryGrams: 19_000 };
  it('confirms equal readings', () => {
    expect(
      reconcileWeights({ supplierGrams: 20_000, collectorGrams: 20_000, factoryGrams: 20_000 }),
    ).toMatchObject({ status: 'MATCHED', proposedGrams: 20_000 });
  });
  it('proposes the average at exactly 1 kg apart', () => {
    expect(reconcileWeights(readings)).toMatchObject({
      status: 'WITHIN_TOLERANCE',
      differenceGrams: 1000,
      proposedGrams: 19_533,
    });
  });
  it('proposes nothing at 1.001 kg apart', () => {
    expect(reconcileWeights({ ...readings, factoryGrams: 18_999 })).toMatchObject({
      status: 'MISMATCH',
      proposedGrams: null,
    });
  });
  it('uses the percentage when it is larger than the fixed tolerance', () => {
    const load = { collectorGrams: 100_000, factoryGrams: 98_000 };
    expect(reconcileWeights(load).status).toBe('MISMATCH');
    expect(reconcileWeights(load, { grams: 1000, basisPoints: 200 })).toMatchObject({
      status: 'WITHIN_TOLERANCE',
      toleranceGrams: 2000,
      proposedGrams: 99_000,
    });
  });
  it('marks a factory-only reading', () => {
    expect(reconcileWeights({ factoryGrams: 20_000 }).status).toBe('SINGLE_READING');
  });
});

describe('distance to a route', () => {
  const route = [{ lat: 6.25, lng: 80.5 }, { lat: 6.25, lng: 80.6 }];
  it('measures to the nearest part of the road, not the nearest stop', () => {
    expect(distanceToRoute({ lat: 6.26, lng: 80.55 }, route)).toBeCloseTo(1113, 0);
  });
  it('measures to the end when the point is past it', () => {
    expect(distanceToRoute({ lat: 6.25, lng: 80.61 }, route)).toBeCloseTo(1107, 0);
  });
  it('is never near an empty route', () => {
    expect(distanceToRoute({ lat: 6.25, lng: 80.5 }, [])).toBe(Infinity);
  });
});

it('uses the Sri Lankan day after 18:30 UTC', () => {
  expect(colomboDay(new Date('2026-12-31T18:29:59Z'))).toBe('2026-12-31');
  expect(colomboDay(new Date('2026-12-31T18:30:00Z'))).toBe('2027-01-01');
  expect(colomboTime('2026-12-31T18:35:00Z')).toBe('00:05');
});

it('reads and shows weights and money', () => {
  expect(parseKg('42.5')).toBe(42_500);
  expect(['', 'x', '1,5', '-1', '1.2345'].map(parseKg)).toEqual([null, null, null, null, null]);
  expect(formatKg(1_036_550)).toBe('1,036.55 kg');
  expect(formatMoney(731_000)).toBe('Rs 7,310.00');
});
