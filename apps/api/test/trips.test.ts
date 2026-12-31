import { colomboDay } from '@tea/shared';
import type { MyTrip, NoticeView } from '@tea/shared';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { startApi, type Api, type Team } from './harness.ts';

let api: Api;
let team: Team;
let sequence = 0;
beforeAll(async () => {
  api = await startApi();
});
afterAll(() => api.stop());
beforeEach(async () => {
  team = await api.team(`R${String.fromCharCode(65 + sequence++)}`);
});

type Client = Team['supplier'];
const ask = (client: Client = team.supplier, body: object = { sacksRequested: 3 }) => client.post('/me/pickup', body);
const trip = async (client: Client = team.collector) => (await client.get('/me/trip').expect(200)).body as MyTrip;
const loadAll = (plan: MyTrip) => plan.waiting.filter((p) => p.sacksRequested > 0).map((p) => ({ pickupId: p.id, loaded: true }));
const start = async (client: Client = team.collector) => client.post('/me/trip/start', { load: loadAll(await trip(client)) });
const weigh = (key: string = crypto.randomUUID()) =>
  team.collector.post('/deliveries/readings', { supplierId: team.supplierId, grossGrams: 20_000, sackCount: 1, sacksGiven: 3 }, { 'Idempotency-Key': key });
const told = async (client: Client) => ((await client.get('/me/notices').expect(200)).body as NoticeView[]).map((n) => n.type);
const at = (lat: number, lng: number, ms = 0) => ({ lat, lng, recordedAt: new Date(Date.now() + ms).toISOString() });
const newSupplier = async (collectorId: string | null = team.collectorId) =>
  api.activate((await api.register('/suppliers', api.supplierBody(team.factoryId, collectorId))).id);

it('runs a whole trip, and tells each person what they need to know', async () => {
  expect((await ask().expect(201)).body).toMatchObject({ pickup: { status: 'REQUESTED', sacksRequested: 3 }, position: null });
  const started = (await start().then((r) => r)).body as MyTrip;
  expect(started.trip!.stops).toEqual([expect.objectContaining({ status: 'ON_THE_WAY', sacksLoaded: 3 })]);
  expect(await told(team.supplier)).toEqual(['TRIP_STARTED']);

  // About 5 km away, then about 500 m away. The registered place is 6.25, 80.5.
  await team.collector.post('/me/trip/positions', { points: [at(6.295, 80.5, 10)] }).expect(204);
  expect(await told(team.supplier)).toEqual(['TRIP_STARTED']);
  await team.collector.post('/me/trip/positions', { points: [at(6.2545, 80.5, 20)] }).expect(204);
  expect((await team.supplier.get('/me/pickup')).body.position).toMatchObject({ lat: 6.2545 });
  expect((await team.collector.post('/me/trip/finish')).body.code).toBe('STOPS_LEFT');

  const key = crypto.randomUUID();
  await weigh(key).expect(201);
  await weigh(key).expect(201);
  const after = (await team.supplier.get('/me/pickup')).body;
  expect(after).toMatchObject({ pickup: { status: 'COLLECTED' }, position: null });
  await team.collector.post('/me/trip/finish').expect(200);
  expect(await told(team.supplier)).toEqual(['COLLECTOR_NEAR', 'TRIP_STARTED']);
  expect(await told(team.staff)).toEqual(['TRIP_FINISHED']);
  await ask().expect(201); // More leaf in the afternoon.
});

describe('asking for a pickup', () => {
  it('allows one open request, even from two taps at once', async () => {
    const statuses = (await Promise.all([ask(), ask()])).map((r) => r.status).sort();
    expect(statuses).toEqual([201, 409]);
  });

  it('uses another place for the day without changing the registered one', async () => {
    const { body } = await ask(team.supplier, { sacksRequested: 0, location: { lat: 6.3, lng: 80.55 } }).expect(201);
    expect(body.pickup.location).toEqual({ lat: 6.3, lng: 80.55 });
    expect((await team.staff.get('/suppliers')).body.items[0].location).toEqual({ lat: 6.25, lng: 80.5 });
  });

  it('can be cancelled only before the trip starts', async () => {
    await ask();
    expect((await team.supplier.post('/me/pickup/cancel').expect(200)).body.pickup).toBeNull();
    await ask().expect(201);
    await start();
    expect((await team.supplier.post('/me/pickup/cancel')).body.code).toBe('COLLECTOR_ON_THE_WAY');
  });

  it('says so when the supplier has no collector', async () => {
    expect((await ask(await newSupplier(null))).body.code).toBe('NO_COLLECTOR');
  });
});

describe('starting a trip', () => {
  it('needs every sack order loaded, or a reason', async () => {
    await ask();
    const pickupId = (await trip()).waiting[0]!.id;
    const attempt = (load: object[]) => team.collector.post('/me/trip/start', { load });
    expect((await attempt([])).body.code).toBe('LOAD_LIST_CHANGED');
    expect((await attempt([{ pickupId, loaded: false }])).body.code).toBe('VALIDATION_FAILED');
    const { body } = await attempt([{ pickupId, loaded: false, reason: 'No sacks left' }]).expect(200);
    expect(body.trip.stops[0].sacksLoaded).toBe(0);
  });

  it('starts once when the button is pressed twice', async () => {
    const statuses = (await Promise.all([start(), start()])).map((r) => r.status).sort();
    expect(statuses).toEqual([200, 409]);
  });

  it('never loses a request made at the moment of starting', async () => {
    for (let round = 0; round < 5; round++) {
      const supplier = await newSupplier();
      await Promise.all([ask(supplier, { sacksRequested: 0 }).expect(201), start()]);
      const { trip: active, waiting } = await trip();
      expect(waiting).toEqual([]);
      expect(active!.stops.filter((s) => s.status === 'ON_THE_WAY')).toHaveLength(1);
      await team.collector.post(`/me/trip/stops/${active!.stops.at(-1)!.id}/missed`, { reason: 'NO_LEAVES' }).expect(200);
      await team.collector.post('/me/trip/finish').expect(200);
    }
  });

  it('adds later requests to the trip and tells the collector', async () => {
    await start();
    await ask().expect(201);
    expect((await trip()).trip!.stops[0]).toMatchObject({ status: 'ON_THE_WAY', sacksLoaded: 0 });
    expect(await told(team.collector)).toEqual(['NEW_STOP']);
  });
});

describe('a phone that was without signal', () => {
  const weighedBefore = (secondsAgo: number) =>
    team.collector.post('/deliveries/readings', { supplierId: team.supplierId, grossGrams: 20_000, sackCount: 1, secondsAgo }, { 'Idempotency-Key': crypto.randomUUID() });

  it('closes the stop even when the factory has already confirmed the leaf', async () => {
    await ask();
    await start();
    const weighed = await team.staff.post('/deliveries/weigh', {
      supplierId: team.supplierId, businessDate: colomboDay(), grossGrams: 20_000, sackCount: 1, water: { grams: 0 }, unfit: { grams: 0 },
    });
    await team.staff.post(`/deliveries/${weighed.body.id}/confirm`, { revision: weighed.body.revision }).expect(200);
    expect((await weighedBefore(1)).body.code).toBe('ALREADY_CONFIRMED');
    await team.collector.post('/me/trip/finish').expect(200);
  });

  it('does not close a request made after the weight', async () => {
    await start();
    await ask().expect(201);
    await weighedBefore(3600).expect(201);
    expect((await trip()).trip!.stops[0]!.status).toBe('ON_THE_WAY');
  });

  it('can say twice that a stop was missed, and the supplier is told once', async () => {
    await ask();
    await start();
    const { id } = (await trip()).trip!.stops[0]!;
    for (const _ of [1, 2]) await team.collector.post(`/me/trip/stops/${id}/missed`, { reason: 'NOBODY_THERE' }).expect(200);
    expect((await told(team.supplier)).filter((type) => type === 'PICKUP_MISSED')).toHaveLength(1);
  });
});

it('counts a missed stop as collected when the collector comes back for the leaf', async () => {
  await ask();
  await start();
  const { id } = (await trip()).trip!.stops[0]!;
  await team.collector.post(`/me/trip/stops/${id}/missed`, { reason: 'NOBODY_THERE' }).expect(200);
  await weigh().expect(201);
  expect((await team.supplier.get('/me/pickup')).body.pickup).toMatchObject({ status: 'COLLECTED', missedReason: null });
  expect((await trip()).trip!.stops[0]!.status).toBe('COLLECTED');
});

describe('position', () => {
  it('accepts a repeated batch, and never moves backwards', async () => {
    await start();
    const late = { points: [at(6.3, 80.5, 5)] };
    const recent = { points: [at(6.28, 80.5, 50)] };
    await Promise.all([1, 2, 3].map(() => team.collector.post('/me/trip/positions', recent).expect(204)));
    await team.collector.post('/me/trip/positions', late).expect(204);
    expect((await trip()).trip!.position).toMatchObject({ lat: 6.28 });
    const id = (await trip()).trip!.id;
    const { Types } = await import('mongoose');
    expect(await api.connection.models['LocationPoint']!.countDocuments({ tripId: new Types.ObjectId(id) })).toBe(2);
  });

  it('says "near" once when batches overlap', async () => {
    await ask();
    await start();
    await Promise.all([10, 20, 30].map((ms) => team.collector.post('/me/trip/positions', { points: [at(6.25, 80.5, ms)] })));
    expect((await told(team.supplier)).filter((type) => type === 'COLLECTOR_NEAR')).toHaveLength(1);
  });

  it('ignores times before the trip or far in the future', async () => {
    await start();
    await team.collector.post('/me/trip/positions', { points: [at(6.3, 80.5, -3_600_000), at(6.3, 80.5, 3_600_000)] }).expect(204);
    expect((await trip()).trip!.position).toBeNull();
    // A phone clock that is two minutes slow still works.
    await team.collector.post('/me/trip/positions', { points: [at(6.3, 80.5, -120_000)] }).expect(204);
    expect((await trip()).trip!.position).toMatchObject({ lat: 6.3 });
  });
});

describe('when something goes wrong', () => {
  it('tells the factory and only the suppliers who are still waiting', async () => {
    const collected = await newSupplier();
    await ask(collected, { sacksRequested: 0 });
    await ask();
    await start();
    const done = (await trip()).trip!.stops.find((s) => s.supplierId !== team.supplierId)!;
    await team.collector.post(`/me/trip/stops/${done.id}/missed`, { reason: 'NOBODY_THERE' }).expect(200);
    await team.collector.post('/me/problems', { type: 'BREAKDOWN', note: 'Flat tyre' }).expect(204);
    expect(await told(team.supplier)).toContain('PROBLEM_BREAKDOWN');
    expect(await told(collected)).not.toContain('PROBLEM_BREAKDOWN');
    expect(await told(team.staff)).toContain('PROBLEM_BREAKDOWN');
    expect((await team.staff.get('/trips/today')).body.problems).toEqual([expect.objectContaining({ type: 'BREAKDOWN', note: 'Flat tyre' })]);
  });

  it('lets staff give the stop to another collector, who can then weigh it', async () => {
    await ask();
    await start();
    const other = await api.register('/collectors', api.collectorBody(team.factoryId));
    const client = await api.activate(other.id);
    const stop = (await trip()).trip!.stops[0]!;
    await team.staff.post(`/pickups/${stop.id}/assign`, { collectorId: other.id }).expect(200);
    expect((await trip()).trip!.stops).toEqual([]);
    expect((await trip(client)).waiting).toHaveLength(1);
    await start(client);
    await client.post('/deliveries/readings', { supplierId: team.supplierId, grossGrams: 9000, sackCount: 1 }, { 'Idempotency-Key': crypto.randomUUID() }).expect(201);
    expect((await team.supplier.get('/me/pickup')).body.pickup.status).toBe('COLLECTED');
  });

  it('keeps trips and stops inside one factory', async () => {
    await ask();
    const stop = (await trip()).waiting[0]!;
    const other = await api.team(`Q${String.fromCharCode(65 + sequence)}`);
    expect((await other.staff.post(`/pickups/${stop.id}/assign`, { collectorId: other.collectorId })).body.code).toBe('WRONG_FACTORY');
    await team.staff.post(`/pickups/${stop.id}/assign`, { collectorId: other.collectorId }).expect(404);
    expect((await other.staff.get('/trips/today')).body.waiting).toEqual([]);
  });
});
