import { Injectable } from '@nestjs/common';
import { InjectConnection, InjectModel } from '@nestjs/mongoose';
import { colomboDay, DEFAULT_NEAR_METRES, distanceBetween } from '@tea/shared';
import type {
  MissedReason,
  MyPickup,
  MyTrip,
  PickupInput,
  PickupsQuery,
  PickupView,
  Position,
  PositionsInput,
  ProblemInput,
  StartTripInput,
  TodayOnTheRoad,
  TripView,
} from '@tea/shared';
import { Types, type ClientSession, type Connection, type Model } from 'mongoose';
import { assertFactory, factoryScope, type Actor } from '../auth/actor.ts';
import { ApiError, notFound } from '../common/api-error.ts';
import { isDuplicateKey } from '../common/error-filter.ts';
import { AuditService } from '../database/audit.service.ts';
import { fromGeoJson, toGeoJson } from '../database/geo-json.ts';
import type { LocationPoint, Pickup, Problem, Trip } from '../database/schemas.ts';
import { FactoriesService } from '../factories/factories.service.ts';
import { NotificationsService } from '../notifications/notifications.ts';
import { PeopleService } from '../people/people.service.ts';

type Labels = Awaited<ReturnType<PeopleService['labels']>>;
/** Phone clocks are often a little wrong, in either direction. */
const CLOCK_DRIFT_MS = 5 * 60_000;

@Injectable()
export class TripsService {
  constructor(
    @InjectConnection() private readonly connection: Connection,
    @InjectModel('Pickup') private readonly pickups: Model<Pickup>,
    @InjectModel('Trip') private readonly trips: Model<Trip>,
    @InjectModel('LocationPoint') private readonly points: Model<LocationPoint>,
    @InjectModel('Problem') private readonly problems: Model<Problem>,
    private readonly people: PeopleService,
    private readonly factories: FactoriesService,
    private readonly notifications: NotificationsService,
    private readonly audit: AuditService,
  ) {}

  // ---- Supplier

  /** "Leaves ready today". Joins the collector's trip at once if it has already started. */
  async request(actor: Actor, input: PickupInput): Promise<MyPickup> {
    const supplier = await this.people.supplier(actor.id);
    const { collectorId } = supplier;
    if (!collectorId) throw new ApiError(409, 'NO_COLLECTOR', 'No collector comes to this supplier yet');
    try {
      await this.connection.transaction(async (session) => {
        await this.people.lockPlan(collectorId, session);
        const trip = await this.activeTrip(collectorId, session);
        await this.pickups.create(
          [
            {
              factoryId: supplier.factoryId,
              supplierId: supplier._id,
              collectorId,
              businessDate: colomboDay(),
              active: true,
              location: input.location ? toGeoJson(input.location) : supplier.location,
              sacksRequested: input.sacksRequested,
              ...this.joining(trip),
            },
          ],
          { session },
        );
        if (trip) await this.notifications.send([collectorId], { type: 'NEW_STOP', name: actor.user.name }, session);
      });
    } catch (error) {
      if (isDuplicateKey(error)) throw new ApiError(409, 'ALREADY_REQUESTED', 'Already told the collector');
      throw error;
    }
    return this.myPickup(actor);
  }

  async cancel(actor: Actor): Promise<MyPickup> {
    const cancelled = await this.pickups.updateOne(
      { supplierId: actor.id, status: 'REQUESTED' },
      { $set: { status: 'CANCELLED', active: false } },
    );
    if (cancelled.matchedCount === 0) {
      const onTheWay = await this.pickups.exists({ supplierId: actor.id, status: 'ON_THE_WAY' });
      if (onTheWay) throw new ApiError(409, 'COLLECTOR_ON_THE_WAY', 'The collector is already on the way');
      throw notFound('Request');
    }
    return this.myPickup(actor);
  }

  async myPickup(actor: Actor): Promise<MyPickup> {
    const pickup = await this.pickups
      .findOne({ supplierId: actor.id, status: { $ne: 'CANCELLED' }, $or: [{ active: true }, { businessDate: colomboDay() }] })
      .sort({ _id: -1 })
      .lean<Pickup>();
    if (!pickup) return { pickup: null, collector: null, position: null };
    const { collectorId } = pickup;
    const [labels, collector, trip] = await Promise.all([
      this.people.labels([pickup.supplierId, collectorId]),
      this.people.collector(collectorId),
      // Suppliers can follow the collector only until their own leaf is picked up.
      pickup.status === 'ON_THE_WAY' ? this.trips.findById(pickup.tripId).lean<Trip>() : null,
    ]);
    const label = labels.get(collectorId.toHexString());
    return {
      pickup: this.pickupView(pickup, labels),
      collector: { name: label?.name ?? '', mobile: label?.mobile ?? '', vehicleNumber: collector.vehicle!.number },
      position: this.position(trip),
    };
  }

  // ---- Collector

  async myTrip(actor: Actor): Promise<MyTrip> {
    const trip = await this.activeTrip(actor.id);
    const waiting = await this.waitingFor(actor.id);
    const labels = await this.people.labels(waiting.map((p) => p.supplierId));
    return {
      trip: trip ? (await this.tripViews([trip]))[0]! : null,
      waiting: waiting.map((p) => this.pickupView(p, labels)),
    };
  }

  /** Starts only when every sack request is loaded, or left behind with a reason. */
  async start(actor: Actor, input: StartTripInput): Promise<MyTrip> {
    const collector = await this.people.collector(actor.id);
    await this.connection.transaction(async (session) => {
      await this.people.lockPlan(actor.id, session);
      if (await this.activeTrip(actor.id, session)) {
        throw new ApiError(409, 'TRIP_ALREADY_STARTED', 'Finish the current trip first');
      }
      const waiting = await this.waitingFor(actor.id, session);
      const lines = new Map(input.load.map((line) => [line.pickupId, line]));
      const toLoad = waiting.filter((p) => p.sacksRequested > 0);
      if (lines.size !== toLoad.length || toLoad.some((p) => !lines.has(p._id.toHexString()))) {
        throw new ApiError(409, 'LOAD_LIST_CHANGED', 'The list changed. Check it again');
      }
      const [trip] = await this.trips.create(
        [
          {
            factoryId: collector.factoryId,
            collectorId: actor.id,
            vehicleNumber: collector.vehicle!.number,
            businessDate: colomboDay(),
            status: 'ACTIVE',
            startedAt: new Date(),
          },
        ],
        { session },
      );
      if (waiting.length > 0) {
        await this.pickups.bulkWrite(
          waiting.map((p) => {
            const line = lines.get(p._id.toHexString());
            return {
              updateOne: {
                filter: { _id: p._id },
                update: {
                  $set: {
                    status: 'ON_THE_WAY' as const,
                    tripId: trip!._id,
                    sacksLoaded: line?.loaded ? p.sacksRequested : 0,
                    notLoadedReason: line && !line.loaded ? line.reason! : null,
                  },
                },
              },
            };
          }),
          { session },
        );
      }
      await this.notifications.send(waiting.map((p) => p.supplierId), { type: 'TRIP_STARTED', name: actor.user.name }, session);
      await this.audit.record(
        { actorId: actor.id, factoryId: collector.factoryId, action: 'trip.started', targetId: trip!._id, details: { stops: waiting.length } },
        session,
      );
    });
    return this.myTrip(actor);
  }

  async miss(actor: Actor, pickupId: string, missedReason: MissedReason): Promise<MyTrip> {
    await this.connection.transaction(async (session) => {
      const pickup = await this.pickups
        .findOneAndUpdate(
          { _id: pickupId, collectorId: actor.id, status: 'ON_THE_WAY' },
          { $set: { status: 'MISSED', active: false, missedReason } },
          { session, returnDocument: 'after' },
        )
        .lean<Pickup>();
      if (!pickup) {
        // The phone sends it again when the first answer was lost.
        const repeat = await this.pickups.exists({ _id: pickupId, collectorId: actor.id, status: 'MISSED' }).session(session);
        if (repeat) return;
        throw notFound('Stop');
      }
      await this.notifications.send([pickup.supplierId], { type: 'PICKUP_MISSED', name: actor.user.name }, session);
    });
    return this.myTrip(actor);
  }

  async finish(actor: Actor): Promise<MyTrip> {
    await this.connection.transaction(async (session) => {
      await this.people.lockPlan(actor.id, session);
      const trip = await this.activeTrip(actor.id, session);
      if (!trip) throw new ApiError(409, 'NO_ACTIVE_TRIP', 'No trip has started');
      if (await this.pickups.exists({ tripId: trip._id, status: 'ON_THE_WAY' }).session(session)) {
        throw new ApiError(409, 'STOPS_LEFT', 'Some suppliers are still waiting');
      }
      await this.trips.updateOne({ _id: trip._id }, { $set: { status: 'FINISHED', finishedAt: new Date() } }, { session });
      await this.notifications.toFactory(trip.factoryId, { type: 'TRIP_FINISHED', name: actor.user.name }, session);
      await this.audit.record({ actorId: actor.id, factoryId: trip.factoryId, action: 'trip.finished', targetId: trip._id }, session);
    });
    return this.myTrip(actor);
  }

  /** Tells the factory and every supplier who is still waiting. Works before a trip starts too. */
  async reportProblem(actor: Actor, input: ProblemInput): Promise<void> {
    const { factoryId } = await this.people.collector(actor.id);
    await this.connection.transaction(async (session) => {
      const trip = await this.activeTrip(actor.id, session);
      const waiting = await this.pickups.find({ collectorId: actor.id, active: true }).session(session).lean<Pickup[]>();
      await this.problems.create(
        [{ ...input, factoryId, collectorId: actor.id, tripId: trip?._id ?? null, businessDate: colomboDay(), at: new Date() }],
        { session },
      );
      const notice = { type: `PROBLEM_${input.type}` as const, name: actor.user.name };
      await this.notifications.send(waiting.map((p) => p.supplierId), notice, session);
      await this.notifications.toFactory(factoryId, notice, session);
    });
  }

  /** Phones send positions in batches, and send a batch again if the reply was lost. */
  async addPositions(actor: Actor, input: PositionsInput): Promise<void> {
    const trip = await this.activeTrip(actor.id);
    if (!trip) throw new ApiError(409, 'NO_ACTIVE_TRIP', 'No trip has started');
    const earliest = trip.startedAt.getTime() - CLOCK_DRIFT_MS;
    const latest = Date.now() + CLOCK_DRIFT_MS;
    const points = input.points
      .map(({ recordedAt, ...point }) => ({ point, recordedAt: new Date(recordedAt) }))
      .filter((p) => p.recordedAt.getTime() >= earliest && p.recordedAt.getTime() <= latest)
      .sort((a, b) => a.recordedAt.getTime() - b.recordedAt.getTime());
    const last = points.at(-1);
    if (!last) return;

    const saving = this.points.bulkWrite(
      points.map(({ point, recordedAt }) => ({
        updateOne: {
          filter: { tripId: trip._id, recordedAt },
          update: { $setOnInsert: { point: toGeoJson(point) } },
          upsert: true,
        },
      })),
      { ordered: false },
    );
    // Two copies of one batch can arrive together. The points are then already saved.
    await saving.catch((error: unknown) => {
      if (!isDuplicateKey(error)) throw error;
    });
    // An old batch that arrives late must not move the collector backwards.
    await this.trips.updateOne(
      { _id: trip._id, status: 'ACTIVE', $or: [{ position: null }, { 'position.recordedAt': { $lt: last.recordedAt } }] },
      { $set: { position: { point: toGeoJson(last.point), recordedAt: last.recordedAt } } },
    );
    await this.tellNearby(trip, points.map((p) => p.point), actor.user.name);
  }

  /** Called when a collector records a weight. Does nothing if there was no request. */
  async markCollected(actor: Actor, supplierId: Types.ObjectId, at: Date, sacksGiven: number | null): Promise<void> {
    // A weight that was sent late must not close a request that the supplier made after it. Ids start with the time.
    const madeBefore = { $lte: Types.ObjectId.createFromTime(Math.ceil(at.getTime() / 1000) + 1) };
    const stop = { _id: madeBefore, supplierId, collectorId: actor.id };
    const change = { $set: { status: 'COLLECTED' as const, active: false, missedReason: null, sacksGiven } };
    const waiting = await this.pickups.updateOne({ ...stop, status: 'ON_THE_WAY' }, change);
    if (waiting.matchedCount > 0) return;
    // The collector may come back later to a stop that failed the first time.
    await this.pickups.findOneAndUpdate({ ...stop, status: 'MISSED', businessDate: colomboDay(at) }, change, { sort: { _id: -1 } });
  }

  /** True when staff gave this collector today's stop, even if the supplier is on another round. */
  async isAssigned(collectorId: Types.ObjectId, supplierId: Types.ObjectId): Promise<boolean> {
    const found = await this.pickups.exists({
      collectorId,
      supplierId,
      status: { $ne: 'CANCELLED' },
      $or: [{ active: true }, { businessDate: colomboDay() }],
    });
    return found !== null;
  }

  // ---- Staff

  async today(actor: Actor, query: PickupsQuery): Promise<TodayOnTheRoad> {
    const scope = factoryScope(actor, query.factoryId);
    const inFactory = scope ? { factoryId: { $in: scope } } : {};
    const [trips, waiting, problems] = await Promise.all([
      this.trips.find({ ...inFactory, status: 'ACTIVE' }).lean<Trip[]>(),
      this.pickups.find({ ...inFactory, status: 'REQUESTED' }).sort({ _id: 1 }).lean<Pickup[]>(),
      this.problems.find({ ...inFactory, businessDate: colomboDay() }).sort({ _id: -1 }).lean<Problem[]>(),
    ]);
    const labels = await this.people.labels([...waiting.map((p) => p.supplierId), ...problems.map((p) => p.collectorId)]);
    return {
      trips: await this.tripViews(trips),
      waiting: waiting.map((p) => this.pickupView(p, labels)),
      problems: problems.map((p) => ({
        id: p._id.toHexString(),
        collectorName: labels.get(p.collectorId.toHexString())?.name ?? '',
        type: p.type,
        note: p.note,
        at: p.at.toISOString(),
      })),
    };
  }

  /** Gives a stop to another collector, for example after a breakdown. */
  async assign(actor: Actor, pickupId: string, collectorId: string): Promise<PickupView> {
    const collector = await this.people.collector(collectorId);
    const pickup = await this.connection.transaction(async (session) => {
      await this.people.lockPlan(collector._id, session);
      const current = await this.pickups.findById(pickupId).session(session).lean<Pickup>();
      if (!current) throw notFound('Request');
      assertFactory(actor, current.factoryId);
      if (!collector.factoryId.equals(current.factoryId)) throw notFound('Collector');
      const trip = await this.activeTrip(collector._id, session);
      const moved = await this.pickups
        .findOneAndUpdate(
          { _id: current._id, active: true },
          { $set: { collectorId: collector._id, nearNotified: false, sacksLoaded: null, ...this.joining(trip) } },
          { session, returnDocument: 'after' },
        )
        .lean<Pickup>();
      if (!moved) throw new ApiError(409, 'CHANGED_SINCE_VIEWED', 'This stop is already finished');
      const labels = await this.people.labels([current.supplierId]);
      const name = labels.get(current.supplierId.toHexString())?.name ?? '';
      await this.notifications.send([collector._id], { type: 'NEW_STOP', name }, session);
      await this.audit.record(
        {
          actorId: actor.id,
          factoryId: current.factoryId,
          action: 'pickup.assigned',
          targetId: current._id,
          details: { from: current.collectorId, to: collector._id },
        },
        session,
      );
      return moved;
    });
    return this.pickupView(pickup, await this.people.labels([pickup.supplierId]));
  }

  // ---- Helpers

  /** A stop added after the trip left cannot have its sacks on board. */
  private joining(trip: Trip | null) {
    return trip
      ? { status: 'ON_THE_WAY' as const, tripId: trip._id, sacksLoaded: 0 }
      : { status: 'REQUESTED' as const, tripId: null };
  }

  private async tellNearby(trip: Trip, points: { lat: number; lng: number }[], name: string): Promise<void> {
    const waiting = await this.pickups.find({ tripId: trip._id, status: 'ON_THE_WAY', nearNotified: false }).lean<Pickup[]>();
    if (waiting.length === 0) return;
    const nearMetres = (await this.factories.get(trip.factoryId)).settings!.nearMetres ?? DEFAULT_NEAR_METRES;
    for (const pickup of waiting) {
      const place = fromGeoJson(pickup.location);
      if (!points.some((point) => distanceBetween(point, place) <= nearMetres)) continue;
      await this.connection.transaction(async (session) => {
        // The condition makes sure that two overlapping batches send one message.
        const first = await this.pickups.updateOne(
          { _id: pickup._id, status: 'ON_THE_WAY', nearNotified: false },
          { $set: { nearNotified: true } },
          { session },
        );
        if (first.modifiedCount === 1) await this.notifications.send([pickup.supplierId], { type: 'COLLECTOR_NEAR', name }, session);
      });
    }
  }

  private activeTrip(collectorId: Types.ObjectId, session?: ClientSession) {
    return this.trips.findOne({ collectorId, status: 'ACTIVE' }).session(session ?? null).lean<Trip>();
  }

  private waitingFor(collectorId: Types.ObjectId, session?: ClientSession) {
    return this.pickups.find({ collectorId, status: 'REQUESTED' }).sort({ _id: 1 }).session(session ?? null).lean<Pickup[]>();
  }

  private async tripViews(trips: Trip[]): Promise<TripView[]> {
    const stops = await this.pickups.find({ tripId: { $in: trips.map((t) => t._id) } }).sort({ _id: 1 }).lean<Pickup[]>();
    const labels = await this.people.labels([...trips.map((t) => t.collectorId), ...stops.map((s) => s.supplierId)]);
    return trips.map((trip) => {
      const label = labels.get(trip.collectorId.toHexString());
      return {
        id: trip._id.toHexString(),
        collectorId: trip.collectorId.toHexString(),
        collectorName: label?.name ?? '',
        collectorMobile: label?.mobile ?? '',
        vehicleNumber: trip.vehicleNumber,
        startedAt: trip.startedAt.toISOString(),
        position: this.position(trip),
        stops: stops.filter((s) => s.tripId!.equals(trip._id)).map((s) => this.pickupView(s, labels)),
      };
    });
  }

  private position(trip: Trip | null): Position | null {
    if (!trip?.position) return null;
    return { ...fromGeoJson(trip.position.point), recordedAt: trip.position.recordedAt.toISOString() };
  }

  private pickupView(pickup: Pickup, labels: Labels): PickupView {
    const label = labels.get(pickup.supplierId.toHexString());
    return {
      id: pickup._id.toHexString(),
      businessDate: pickup.businessDate,
      status: pickup.status,
      supplierId: pickup.supplierId.toHexString(),
      supplierName: label?.name ?? '',
      supplierMemberNo: label?.memberNo ?? '',
      supplierMobile: label?.mobile ?? '',
      collectorId: pickup.collectorId.toHexString(),
      location: fromGeoJson(pickup.location),
      sacksRequested: pickup.sacksRequested,
      sacksLoaded: pickup.sacksLoaded ?? null,
      missedReason: (pickup.missedReason as MissedReason | null) ?? null,
    };
  }
}
