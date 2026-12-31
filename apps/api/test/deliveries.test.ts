import { colomboDay, colomboDaysAgo, type DeliveryView } from '@tea/shared';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { startApi, type Api, type Team } from './harness.ts';

let api: Api;
let team: Team;
let sequence = 0;
const today = colomboDay();
beforeAll(async () => {
  api = await startApi();
});
afterAll(() => api.stop());
// A new factory each time, because each supplier has one open delivery per day.
beforeEach(async () => {
  team = await api.team(`T${String.fromCharCode(65 + sequence++)}`);
});

const report = (client: Team['supplier'], grossGrams: number, key: string = crypto.randomUUID()) =>
  client.post('/deliveries/readings', { supplierId: team.supplierId, grossGrams, sackCount: 2 }, { 'Idempotency-Key': key });
const weigh = async (grossGrams: number, over: object = {}): Promise<DeliveryView> =>
  (
    await team.staff
      .post('/deliveries/weigh', {
        supplierId: team.supplierId, businessDate: today, grossGrams, sackCount: 2,
        water: { basisPoints: 500 }, unfit: { grams: 500 }, ...over,
      })
      .expect(200)
  ).body;
const confirm = (d: DeliveryView, body: object = {}) =>
  team.staff.post(`/deliveries/${d.id}/confirm`, { revision: d.revision, ...body });
const setPrice = async (centsPerKg: number, validFrom = today) => {
  const price = await team.staff.post('/prices', { factoryId: team.factoryId, centsPerKg, validFrom }).expect(201);
  return api.admin.post(`/prices/${price.body.id}/approve`);
};
const balance = async () => (await team.supplier.get('/me/account').expect(200)).body.payableCents as number;
const entries = async () =>
  api.connection.models['LedgerEntry']!.find({ factoryId: team.factoryId }).sort({ _id: 1 }).lean<{ payableDelta: number; type: string }[]>();

describe('from the first reading to the money', () => {
  it('pays the worked example in the specification: 36.550 kg, LKR 7,310.00', async () => {
    await setPrice(20_000).then((r) => expect(r.status).toBe(200));
    await report(team.supplier, 42_000).expect(201);
    await report(team.collector, 42_000).expect(201);
    const weighed = await weigh(42_000);
    expect(weighed.reconciliation).toMatchObject({ status: 'MATCHED', proposedGrams: 42_000 });
    const { body } = await confirm(weighed).expect(200);
    expect(body).toMatchObject({ status: 'CONFIRMED', weights: { netGrams: 36_550 }, amountCents: 731_000 });
    expect(await balance()).toBe(731_000);
  });

  it('proposes the average for a gap of exactly 1 kg', async () => {
    await report(team.supplier, 42_000);
    await report(team.collector, 41_600);
    const weighed = await weigh(41_000);
    expect(weighed.reconciliation).toMatchObject({ status: 'WITHIN_TOLERANCE', proposedGrams: 41_533 });
    expect((await confirm(weighed).expect(200)).body.weights.grossGrams).toBe(41_533);
  });

  it('makes staff choose a reading and give a reason at 1.001 kg', async () => {
    await report(team.supplier, 42_000);
    const weighed = await weigh(40_999);
    expect(weighed.reconciliation).toMatchObject({ status: 'MISMATCH', proposedGrams: null });
    expect((await confirm(weighed)).body.code).toBe('CHOOSE_A_READING');
    expect((await confirm(weighed, { agreedGrossGrams: 41_500, reason: 'Middle' })).body.code).toBe('CHOOSE_A_READING');
    expect((await confirm(weighed, { agreedGrossGrams: 40_999 })).body.code).toBe('REASON_REQUIRED');
    const { body } = await confirm(weighed, { agreedGrossGrams: 40_999, reason: 'Sack fell on the road' }).expect(200);
    expect(body.reason).toBe('Sack fell on the road');
    const summary = (await api.admin.get(`/deliveries/summary?factoryId=${team.factoryId}`)).body;
    expect(summary).toEqual([expect.objectContaining({ mismatches: 1, confirmed: 1 })]);
  });
});

describe('unreliable connections and simultaneous work', () => {
  it('stores a retried reading once, even after the leaf is confirmed', async () => {
    const key = crypto.randomUUID();
    const first = await report(team.collector, 30_000, key).expect(201);
    await confirm(await weigh(30_000)).expect(200);
    const again = await report(team.collector, 30_000, key).expect(201);
    expect(again.body.id).toBe(first.body.id);
    expect((await team.staff.get('/deliveries')).body.items).toHaveLength(1);
  });

  it('joins readings that arrive at the same moment into one delivery', async () => {
    const [s, c, f] = await Promise.all([report(team.supplier, 30_000), report(team.collector, 30_000), weigh(30_000)]);
    expect(new Set([s.body.id, c.body.id, f.id]).size).toBe(1);
    const [only] = (await team.staff.get('/deliveries')).body.items;
    expect(only).toMatchObject({ status: 'WEIGHED', revision: 2, reconciliation: { status: 'MATCHED' } });
  });

  it('pays once when two people press confirm together', async () => {
    await setPrice(20_000);
    const weighed = await weigh(42_000);
    const statuses = (await Promise.all([confirm(weighed), confirm(weighed)])).map((r) => r.status).sort();
    expect(statuses).toEqual([200, 409]);
    expect(await balance()).toBe(731_000);
    expect(await entries()).toHaveLength(1);
  });

  it('refuses to confirm a comparison that changed since it was shown', async () => {
    const weighed = await weigh(42_000);
    await report(team.supplier, 45_000).expect(201);
    expect((await confirm(weighed)).body.code).toBe('CHANGED_SINCE_VIEWED');
  });

  it('refuses a late supplier reading instead of starting a second delivery', async () => {
    await report(team.collector, 30_000);
    await confirm(await weigh(30_000));
    expect((await report(team.supplier, 30_000)).body.code).toBe('ALREADY_CONFIRMED');
  });
});

describe('weights that a phone sends later', () => {
  const late = (client: Team['supplier'], secondsAgo: number) =>
    client.post('/deliveries/readings', { supplierId: team.supplierId, grossGrams: 30_000, sackCount: 2, secondsAgo }, { 'Idempotency-Key': crypto.randomUUID() });

  it('belong to the day they were weighed', async () => {
    const { body } = await late(team.collector, 86_400).expect(201);
    expect(body.businessDate).toBe(colomboDaysAgo(1));
  });

  it('are refused after yesterday, when the factory can no longer weigh that day', async () => {
    expect((await late(team.collector, 2 * 86_400)).body.code).toBe('TOO_LATE');
  });

  it('do not start a second delivery for leaf the factory has already confirmed', async () => {
    await confirm(await weigh(30_000));
    expect((await late(team.collector, 60)).body.code).toBe('ALREADY_CONFIRMED');
    await late(team.collector, 0).expect(201); // A second load, collected afterwards.
  });
});

describe('fair readings', () => {
  it('hides the other weights until the factory confirms', async () => {
    await report(team.collector, 30_000);
    await report(team.supplier, 30_200);
    const weighed = await weigh(30_100);
    const seen = async (client: Team['supplier']) => (await client.get('/deliveries')).body.items[0] as DeliveryView;
    expect(await seen(team.supplier)).toMatchObject({ collectorReading: null, factoryReading: null, reconciliation: null, supplierReading: { grossGrams: 30_200 } });
    expect(await seen(team.collector)).toMatchObject({ supplierReading: null, collectorReading: { grossGrams: 30_000 } });
    await confirm(weighed).expect(200);
    expect((await seen(team.supplier)).factoryReading).not.toBeNull();
    expect((await seen(team.collector)).amountCents).toBeNull();
  });

  it('does not let anyone change a reading after weighing', async () => {
    await report(team.collector, 30_000);
    await report(team.collector, 31_000).expect(201);
    await weigh(31_000);
    expect((await report(team.collector, 32_000)).body.code).toBe('ALREADY_WEIGHED');
  });

  it('only accepts suppliers on the collector’s round', async () => {
    const other = await api.register('/suppliers', api.supplierBody(team.factoryId, null));
    const response = await team.collector.post('/deliveries/readings', { supplierId: other.id, grossGrams: 5000, sackCount: 1 }, { 'Idempotency-Key': crypto.randomUUID() });
    expect(response.body.code).toBe('NOT_ON_YOUR_ROUND');
  });

  it('ignores a supplier id sent by a supplier', async () => {
    const other = await api.register('/suppliers', api.supplierBody(team.factoryId, null));
    const response = await team.supplier.post('/deliveries/readings', { supplierId: other.id, grossGrams: 5000, sackCount: 1 }, { 'Idempotency-Key': crypto.randomUUID() });
    expect(response.body.supplierId).toBe(team.supplierId);
  });
});

describe('prices', () => {
  it('keeps the money pending without an approved price, then pays it once', async () => {
    const { body } = await confirm(await weigh(42_000)).expect(200);
    expect(body).toMatchObject({ status: 'CONFIRMED', amountCents: null });
    expect(await balance()).toBe(0);
    const approved = await setPrice(20_000);
    expect(approved.body.priced).toBe(1);
    await api.admin.post(`/prices/${approved.body.price.id}/approve`).expect(200);
    expect(await balance()).toBe(731_000);
  });

  it('does not apply or publish a price before an admin approves it', async () => {
    await team.staff.post('/prices', { factoryId: team.factoryId, centsPerKg: 20_000, validFrom: today }).expect(201);
    expect((await team.supplier.get('/prices/today')).body).toEqual({ centsPerKg: null });
    expect((await confirm(await weigh(42_000))).body.amountCents).toBeNull();
  });

  it('refuses a date that does not exist', async () => {
    const response = await team.staff.post('/prices', { factoryId: team.factoryId, centsPerKg: 20_000, validFrom: '2027-02-30' });
    expect(response.body.fields).toHaveProperty('validFrom');
  });

  it('refuses a backdated price over days that already had one', async () => {
    await setPrice(20_000, '2026-01-01').then((r) => expect(r.status).toBe(200));
    expect((await setPrice(25_000, '2026-02-01')).body.code).toBe('PRICE_ALREADY_IN_FORCE');
  });
});

describe('corrections and settings', () => {
  it('reverses the old money and keeps both entries', async () => {
    await setPrice(20_000);
    const { body } = await confirm(await weigh(42_000));
    const corrected = await team.staff
      .post(`/deliveries/${body.id}/correct`, {
        revision: body.revision, grossGrams: 32_000, sackCount: 2, water: { grams: 0 }, unfit: { grams: 0 }, reason: 'Typed 42, was 32',
      })
      .expect(200);
    expect(corrected.body).toMatchObject({ amountCents: 580_000, weights: { netGrams: 29_000 } });
    expect((await entries()).map((e) => e.payableDelta)).toEqual([731_000, -731_000, 580_000]);
    expect(await balance()).toBe(580_000);
  });

  it('uses the sack weight from the time of weighing', async () => {
    const weighed = await weigh(42_000);
    await api.admin
      .put(`/factories/${team.factoryId}/settings`, { sackWeightGrams: 5000, toleranceGrams: 1000, toleranceBasisPoints: 0, suggestWithinMetres: 3000 })
      .expect(200);
    expect((await confirm(weighed)).body.weights.sackTotalGrams).toBe(3000);
  });

  it('refuses deductions larger than the load, and old dates', async () => {
    const attempt = (over: object) =>
      team.staff.post('/deliveries/weigh', { supplierId: team.supplierId, businessDate: today, grossGrams: 2000, sackCount: 2, water: { grams: 0 }, unfit: { grams: 0 }, ...over });
    expect((await attempt({})).body.code).toBe('DEDUCTIONS_TOO_LARGE');
    expect((await attempt({ grossGrams: 9000, businessDate: '2026-01-01' })).body.code).toBe('VALIDATION_FAILED');
  });

  it('refuses a broken ledger entry inside the database itself', async () => {
    const raw = api.connection.collection('ledgerEntries');
    await expect(raw.insertOne({ payableDelta: 10.5 })).rejects.toThrow(/validation/i);
  });
});
