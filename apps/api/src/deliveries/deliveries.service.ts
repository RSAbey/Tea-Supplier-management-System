import { Injectable } from '@nestjs/common';
import { InjectConnection, InjectModel } from '@nestjs/mongoose';
import { NotificationsService } from '../notifications/notifications.ts';
import { calculateNetWeight, colomboDay, colomboDaysAgo, deliveryAmount, formatKg, reconcileWeights } from '@tea/shared';
import type {
  ConfirmInput,
  CorrectionInput,
  Deduction,
  DeliveriesQuery,
  DeliveryView,
  FactorySummary,
  Page,
  ReadingInput,
  SummaryQuery,
  WeighInput,
  WeightBreakdown,
} from '@tea/shared';
import { Types, type ClientSession, type Connection, type Model } from 'mongoose';
import { assertFactory, factoryScope, type Actor } from '../auth/actor.ts';
import { ApiError, notAllowed, notFound } from '../common/api-error.ts';
import { isDuplicateKey } from '../common/error-filter.ts';
import { before, toPage } from '../common/page.ts';
import { AuditService } from '../database/audit.service.ts';
import type { Delivery } from '../database/schemas.ts';
import { FactoriesService } from '../factories/factories.service.ts';
import { LedgerService } from '../ledger/ledger.service.ts';
import { PeopleService } from '../people/people.service.ts';
import { PricingService } from '../pricing/pricing.service.ts';
import { TripsService } from '../trips/trips.service.ts';
import { deliveryView } from './delivery-view.ts';

const changed = () => new ApiError(409, 'CHANGED_SINCE_VIEWED', 'Someone else changed this. Check it again');
/** Signals that a parallel request got in first, so the step should be tried again. */
class Retry extends Error {}

type Change = Partial<Omit<Delivery, '_id'>>;

@Injectable()
export class DeliveriesService {
  constructor(
    @InjectConnection() private readonly connection: Connection,
    @InjectModel('Delivery') private readonly deliveries: Model<Delivery>,
    private readonly people: PeopleService,
    private readonly factories: FactoriesService,
    private readonly pricing: PricingService,
    private readonly ledger: LedgerService,
    private readonly trips: TripsService,
    private readonly notifications: NotificationsService,
    private readonly audit: AuditService,
  ) {}

  /** A supplier or collector records what they weighed. */
  async addReading(actor: Actor, requestKey: string, input: ReadingInput): Promise<DeliveryView> {
    const isSupplier = actor.role === 'SUPPLIER';
    if (!isSupplier && !input.supplierId) {
      throw new ApiError(400, 'VALIDATION_FAILED', 'Choose the supplier', { supplierId: 'Required' });
    }
    const supplier = await this.people.supplier(isSupplier ? actor.id : input.supplierId!);
    const onRound = supplier.collectorId?.equals(actor.id) || (await this.trips.isAssigned(actor.id, supplier._id));
    if (!isSupplier && !onRound) {
      throw new ApiError(403, 'NOT_ON_YOUR_ROUND', 'This supplier is not on your round');
    }
    // A phone without signal sends the weight later. It still belongs to the day it was weighed.
    const at = new Date(Date.now() - (input.secondsAgo ?? 0) * 1000);
    const businessDate = colomboDay(at);
    if (businessDate < colomboDaysAgo(1)) throw new ApiError(422, 'TOO_LATE', 'Recorded before yesterday');
    const field = isSupplier ? 'supplierReading' : 'collectorReading';
    const reading = {
      grossGrams: input.grossGrams,
      sackCount: input.sackCount,
      at,
      by: actor.id,
      // Scoped to the person, so nobody can fetch another delivery by guessing a key.
      key: `${actor.id.toHexString()}:${requestKey}`,
    };
    const party: Change = { [field]: reading, ...(!isSupplier && { collectorId: actor.id }) };

    const view = await this.retrying(actor, async () => {
      const repeat = await this.deliveries.findOne({ [`${field}.key`]: reading.key }).lean<Delivery>();
      if (repeat) return repeat;

      const open = await this.open(supplier._id, businessDate);
      if (open) {
        if (open.status === 'WEIGHED' && open[field]) {
          throw new ApiError(409, 'ALREADY_WEIGHED', 'The factory has already weighed this leaf');
        }
        const reconciliation = open.factoryReading ? { reconciliation: this.compare({ ...open, ...party }) } : {};
        return this.update(open, { ...party, ...reconciliation });
      }
      // A late entry belongs to the delivery that was already settled, not to a new one.
      // For a collector that is leaf the factory weighed after they did. Leaf they take later is a new load.
      const settled = await this.deliveries.exists({
        supplierId: supplier._id,
        businessDate,
        status: 'CONFIRMED',
        [field]: null,
        ...(!isSupplier && { 'factoryReading.at': { $gte: at } }),
      });
      if (settled) throw new ApiError(409, 'ALREADY_CONFIRMED', 'The factory has already confirmed today’s leaf');
      return this.create({ ...party, factoryId: supplier.factoryId, supplierId: supplier._id, businessDate, status: 'REPORTED' });
    }).finally(async () => {
      // Runs for a refused weight too, because the collector was there and the stop must not stay open.
      // And for a repeated request, in case the first attempt stopped before this line.
      if (!isSupplier) await this.trips.markCollected(actor, supplier._id, at, input.sacksGiven ?? null);
    });
    return view;
  }

  /** The factory weighs the leaf. The answer includes the comparison, so staff see it at once. */
  async weigh(actor: Actor, input: WeighInput): Promise<DeliveryView> {
    const supplier = await this.people.supplier(input.supplierId);
    assertFactory(actor, supplier.factoryId);
    const { businessDate } = input;
    if (businessDate !== colomboDay() && businessDate !== colomboDaysAgo(1)) {
      throw new ApiError(400, 'VALIDATION_FAILED', 'Weigh leaf for today or yesterday', { businessDate: 'Today or yesterday' });
    }
    const { sackWeightGrams, toleranceGrams, toleranceBasisPoints } = (await this.factories.get(supplier.factoryId)).settings!;
    const { grossGrams, sackCount, water, unfit } = input;
    // Refuses impossible deductions now, while the leaf is still on the scale.
    calculateNetWeight({ grossGrams, sackCount, sackWeightGrams, water, unfit });
    const weighed = {
      factoryReading: { grossGrams, sackCount, water, unfit, at: new Date(), by: actor.id },
      settings: { sackWeightGrams, toleranceGrams, toleranceBasisPoints },
      status: 'WEIGHED',
    } satisfies Change as Change;

    const view = await this.retrying(actor, async () => {
      const open = await this.open(supplier._id, businessDate);
      if (open) return this.update(open, { ...weighed, reconciliation: this.compare({ ...open, ...weighed }) });
      return this.create({
        ...weighed,
        factoryId: supplier.factoryId,
        supplierId: supplier._id,
        businessDate,
        reconciliation: this.compare(weighed),
      });
    });
    if (view.reconciliation?.status === 'MISMATCH') {
      await this.notifications.toFactory(supplier.factoryId, {
        type: 'WEIGHTS_DIFFER',
        name: view.supplierName,
        weight: formatKg(view.reconciliation.differenceGrams),
      });
    }
    return view;
  }

  /** Staff accept the proposed weight, or choose one of the readings and say why. */
  async confirm(actor: Actor, id: string, input: ConfirmInput): Promise<DeliveryView> {
    const confirmed = await this.connection.transaction(async (session) => {
      const delivery = await this.forStaff(actor, id, session);
      if (delivery.status === 'CONFIRMED') throw new ApiError(409, 'ALREADY_CONFIRMED', 'Already confirmed');
      if (delivery.status !== 'WEIGHED' || delivery.revision !== input.revision) throw changed();

      const proposed = delivery.reconciliation?.proposedGrams ?? null;
      const agreed = input.agreedGrossGrams ?? proposed;
      const readings = [delivery.supplierReading, delivery.collectorReading, delivery.factoryReading];
      if (agreed === null || (agreed !== proposed && !readings.some((r) => r?.grossGrams === agreed))) {
        throw new ApiError(422, 'CHOOSE_A_READING', 'Choose one of the readings, or weigh again');
      }
      if (agreed !== proposed && !input.reason) {
        throw new ApiError(422, 'REASON_REQUIRED', 'Say why this weight was chosen');
      }
      const { sackCount, water, unfit } = delivery.factoryReading!;
      const weights = this.net(delivery, agreed, sackCount, water as Deduction, unfit as Deduction);
      return this.settle(actor, delivery, weights, input.reason ?? null, 'delivery.confirmed', session);
    });
    // Covers a price that was approved while this confirmation was being saved.
    const priced = confirmed.amountCents === null ? await this.price(actor, confirmed._id) : null;
    return this.present(actor, priced ?? confirmed);
  }

  /** Replaces a confirmed weight. The old money entry stays, with a reversal beside it. */
  async correct(actor: Actor, id: string, input: CorrectionInput): Promise<DeliveryView> {
    const corrected = await this.connection.transaction(async (session) => {
      const delivery = await this.forStaff(actor, id, session);
      if (delivery.status !== 'CONFIRMED' || delivery.revision !== input.revision) throw changed();
      const weights = this.net(delivery, input.grossGrams, input.sackCount, input.water, input.unfit);
      if (delivery.amountCents !== null) {
        await this.postMoney(actor, delivery, -delivery.amountCents!, 'DELIVERY_REVERSAL', session);
      }
      return this.settle(actor, delivery, weights, input.reason, 'delivery.corrected', session);
    });
    return this.present(actor, corrected);
  }

  /** Pays confirmed leaf that was waiting for a price. Safe to run again. */
  async pricePending(actor: Actor, factoryId: Types.ObjectId): Promise<number> {
    const waiting = await this.deliveries
      .find({ factoryId, status: 'CONFIRMED', amountCents: null }, { _id: 1 })
      .lean<{ _id: Types.ObjectId }[]>();
    let priced = 0;
    for (const { _id } of waiting) if (await this.price(actor, _id)) priced++;
    return priced;
  }

  async list(actor: Actor, query: DeliveriesQuery): Promise<Page<DeliveryView>> {
    const rows = await this.deliveries
      .find({
        ...(query.supplierId && { supplierId: query.supplierId }),
        // Last, so a supplier cannot widen the list by sending someone else's id.
        ...this.visibleTo(actor, query.factoryId),
        ...this.between(query),
        ...(query.status && { open: query.status === 'OPEN' }),
        ...before(query.cursor),
      })
      .sort({ _id: -1 })
      .limit(query.limit + 1)
      .lean<Delivery[]>();
    const labels = await this.people.labels(rows.map((row) => row.supplierId));
    return toPage(rows, query.limit, (row) => deliveryView(row, labels, actor));
  }

  async summary(actor: Actor, query: SummaryQuery): Promise<FactorySummary[]> {
    const scope = factoryScope(actor, query.factoryId)?.map((id) => new Types.ObjectId(id));
    const count = (condition: object) => ({ $sum: { $cond: [condition, 1, 0] } });
    const confirmed = { $eq: ['$status', 'CONFIRMED'] };
    const rows = await this.deliveries.aggregate<{ _id: Types.ObjectId } & Omit<FactorySummary, 'factoryId' | 'factoryName'>>([
      { $match: { ...(scope && { factoryId: { $in: scope } }), ...this.between(query) } },
      {
        $group: {
          _id: '$factoryId',
          deliveries: { $sum: 1 },
          confirmed: count(confirmed),
          waiting: count({ $ne: ['$status', 'CONFIRMED'] }),
          mismatches: count({ $eq: ['$reconciliation.status', 'MISMATCH'] }),
          pricePending: count({ $and: [confirmed, { $eq: ['$amountCents', null] }] }),
          netGrams: { $sum: '$weights.netGrams' },
          amountCents: { $sum: '$amountCents' },
        },
      },
    ]);
    const byId = new Map(rows.map(({ _id, ...totals }) => [_id.toHexString(), totals]));
    const none = { deliveries: 0, confirmed: 0, waiting: 0, mismatches: 0, pricePending: 0, netGrams: 0, amountCents: 0 };
    const factories = await this.factories.list(actor);
    return factories
      .filter((factory) => !query.factoryId || factory.id === query.factoryId)
      .map((factory) => ({ factoryId: factory.id, factoryName: factory.name, ...(byId.get(factory.id) ?? none) }));
  }

  /** Average confirmed weight on the days a collector worked, over the last 30 days. */
  async averageDailyGrams(collectorIds: Types.ObjectId[]): Promise<Map<string, number>> {
    const from = colomboDaysAgo(30);
    const rows = await this.deliveries.aggregate<{ _id: Types.ObjectId; average: number }>([
      { $match: { collectorId: { $in: collectorIds }, businessDate: { $gte: from }, status: 'CONFIRMED' } },
      { $group: { _id: { collector: '$collectorId', day: '$businessDate' }, grams: { $sum: '$weights.grossGrams' } } },
      { $group: { _id: '$_id.collector', average: { $avg: '$grams' } } },
    ]);
    return new Map(rows.map((row) => [row._id.toHexString(), Math.round(row.average)]));
  }

  private async price(actor: Actor, id: Types.ObjectId): Promise<Delivery | null> {
    return this.connection.transaction(async (session) => {
      const delivery = await this.deliveries.findById(id).session(session).lean<Delivery>();
      if (!delivery?.weights || delivery.amountCents !== null) return null;
      const centsPerKg = await this.pricing.inForce(delivery.factoryId, delivery.businessDate, session);
      if (centsPerKg === null) return null;
      const amountCents = deliveryAmount(delivery.weights as WeightBreakdown, centsPerKg);
      const priced = await this.update(delivery, { centsPerKg, amountCents }, session);
      await this.postMoney(actor, priced, amountCents, 'DELIVERY', session);
      return priced;
    });
  }

  private async settle(
    actor: Actor,
    delivery: Delivery,
    weights: WeightBreakdown,
    reason: string | null,
    action: string,
    session: ClientSession,
  ): Promise<Delivery> {
    // A correction keeps the price that was first used.
    const centsPerKg =
      delivery.centsPerKg ?? (await this.pricing.inForce(delivery.factoryId, delivery.businessDate, session));
    const amountCents = centsPerKg === null ? null : deliveryAmount(weights, centsPerKg);
    const settled = await this.update(
      delivery,
      { status: 'CONFIRMED', open: false, weights, centsPerKg, amountCents, reason, confirmedBy: actor.id },
      session,
    );
    if (amountCents !== null) await this.postMoney(actor, settled, amountCents, 'DELIVERY', session);
    await this.notifications.send([delivery.supplierId], { type: 'LEAF_CONFIRMED', weight: formatKg(weights.netGrams) }, session);
    await this.audit.record(
      {
        actorId: actor.id,
        factoryId: delivery.factoryId,
        action,
        targetId: delivery._id,
        details: { reason, before: delivery.weights ?? null, after: weights, reconciliation: delivery.reconciliation },
      },
      session,
    );
    return settled;
  }

  private postMoney(
    actor: Actor,
    delivery: Delivery,
    payableDelta: number,
    type: 'DELIVERY' | 'DELIVERY_REVERSAL',
    session: ClientSession,
  ): Promise<void> {
    const { supplierId, factoryId, businessDate, _id: deliveryId, revision } = delivery;
    return this.ledger.post(
      {
        supplierId,
        factoryId,
        businessDate,
        deliveryId,
        type,
        payableDelta,
        creditDelta: 0,
        by: actor.id,
        idempotencyKey: `delivery:${deliveryId.toHexString()}:${revision}:${type}`,
      },
      session,
    );
  }

  private net(delivery: Delivery, grossGrams: number, sackCount: number, water: Deduction, unfit: Deduction) {
    return calculateNetWeight({ grossGrams, sackCount, water, unfit, sackWeightGrams: delivery.settings!.sackWeightGrams! });
  }

  private compare(delivery: Change) {
    return reconcileWeights(
      {
        supplierGrams: delivery.supplierReading?.grossGrams ?? null,
        collectorGrams: delivery.collectorReading?.grossGrams ?? null,
        factoryGrams: delivery.factoryReading!.grossGrams,
      },
      { grams: delivery.settings!.toleranceGrams!, basisPoints: delivery.settings!.toleranceBasisPoints! },
    );
  }

  private open(supplierId: Types.ObjectId, businessDate: string) {
    return this.deliveries.findOne({ supplierId, businessDate, open: true }).lean<Delivery>();
  }

  private async create(fields: Change): Promise<Delivery> {
    try {
      return (await this.deliveries.create({ ...fields, open: true, revision: 0 })).toObject<Delivery>();
    } catch (error) {
      if (isDuplicateKey(error)) throw new Retry();
      throw error;
    }
  }

  /** Writes only if nobody changed the delivery since it was read. */
  private async update(delivery: Delivery, change: Change, session?: ClientSession): Promise<Delivery> {
    const updated = await this.deliveries
      .findOneAndUpdate(
        { _id: delivery._id, revision: delivery.revision },
        { $set: change, $inc: { revision: 1 } },
        { returnDocument: 'after', session: session ?? null },
      )
      .lean<Delivery>();
    if (updated) return updated;
    throw session ? changed() : new Retry();
  }

  private async retrying(actor: Actor, step: () => Promise<Delivery>): Promise<DeliveryView> {
    for (let attempt = 0; attempt < 5; attempt++) {
      try {
        return await this.present(actor, await step());
      } catch (error) {
        if (!(error instanceof Retry)) throw error;
      }
    }
    throw changed();
  }

  private async forStaff(actor: Actor, id: string, session: ClientSession): Promise<Delivery> {
    const delivery = await this.deliveries.findById(id).session(session).lean<Delivery>();
    if (!delivery) throw notFound('Delivery');
    assertFactory(actor, delivery.factoryId);
    return delivery;
  }

  private async present(actor: Actor, delivery: Delivery): Promise<DeliveryView> {
    return deliveryView(delivery, await this.people.labels([delivery.supplierId]), actor);
  }

  private visibleTo(actor: Actor, factoryId?: string) {
    switch (actor.role) {
      case 'SUPPLIER':
        return { supplierId: actor.id };
      case 'COLLECTOR':
        return { collectorId: actor.id };
      case 'ADMIN':
      case 'FACTORY_STAFF': {
        const scope = factoryScope(actor, factoryId);
        return scope ? { factoryId: { $in: scope } } : {};
      }
      default:
        throw notAllowed();
    }
  }

  private between({ from, to }: { from?: string | undefined; to?: string | undefined }) {
    return from || to ? { businessDate: { ...(from && { $gte: from }), ...(to && { $lte: to }) } } : {};
  }
}
