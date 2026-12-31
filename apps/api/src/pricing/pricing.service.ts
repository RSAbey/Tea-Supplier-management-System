import { Injectable } from '@nestjs/common';
import { InjectConnection, InjectModel } from '@nestjs/mongoose';
import { colomboDay, type PriceInput, type PriceView } from '@tea/shared';
import type { ClientSession, Connection, Model, Types } from 'mongoose';
import { assertFactory, factoryScope, type Actor } from '../auth/actor.ts';
import { ApiError, notFound } from '../common/api-error.ts';
import { AuditService } from '../database/audit.service.ts';
import type { LeafPrice } from '../database/schemas.ts';
import { FactoriesService } from '../factories/factories.service.ts';

const view = (price: LeafPrice): PriceView => ({
  id: price._id.toHexString(),
  factoryId: price.factoryId.toHexString(),
  centsPerKg: price.centsPerKg,
  validFrom: price.validFrom,
  season: price.season,
  status: price.status,
});

@Injectable()
export class PricingService {
  constructor(
    @InjectConnection() private readonly connection: Connection,
    @InjectModel('LeafPrice') private readonly prices: Model<LeafPrice>,
    private readonly factories: FactoriesService,
    private readonly audit: AuditService,
  ) {}

  /** The approved price on a business date, or null. There is never a default price. */
  async inForce(factoryId: Types.ObjectId, businessDate: string, session?: ClientSession): Promise<number | null> {
    const price = await this.prices
      .findOne({ factoryId, status: 'APPROVED', validFrom: { $lte: businessDate } })
      .sort({ validFrom: -1 })
      .session(session ?? null)
      .lean<LeafPrice>();
    return price?.centsPerKg ?? null;
  }

  async list(actor: Actor, factoryId?: string): Promise<PriceView[]> {
    const scope = factoryScope(actor, factoryId);
    const rows = await this.prices
      .find(scope ? { factoryId: { $in: scope } } : {})
      .sort({ _id: -1 })
      .limit(100)
      .lean<LeafPrice[]>();
    return rows.map(view);
  }

  /** What suppliers see: approved prices only. */
  async today(actor: Actor): Promise<{ centsPerKg: number | null }> {
    const factoryId = actor.factoryIds[0];
    return { centsPerKg: factoryId ? await this.inForce(factoryId, colomboDay()) : null };
  }

  async propose(actor: Actor, input: PriceInput): Promise<PriceView> {
    assertFactory(actor, input.factoryId);
    const factory = await this.factories.get(input.factoryId);
    return this.connection.transaction(async (session) => {
      const [price] = await this.prices.create(
        [{ ...input, factoryId: factory._id, status: 'PROPOSED', proposedBy: actor.id }],
        { session },
      );
      await this.audit.record(
        { actorId: actor.id, factoryId: factory._id, action: 'price.proposed', targetId: price!._id, details: { centsPerKg: input.centsPerKg, validFrom: input.validFrom } },
        session,
      );
      return view(price!.toObject<LeafPrice>());
    });
  }

  /** Approving an already approved price is allowed, so a caller can safely retry. */
  async decide(actor: Actor, id: string, status: 'APPROVED' | 'REJECTED'): Promise<LeafPrice> {
    return this.connection.transaction(async (session) => {
      const price = await this.prices.findById(id).session(session).lean<LeafPrice>();
      if (!price) throw notFound('Price');
      if (price.status === status) return price;
      if (price.status !== 'PROPOSED') throw new ApiError(409, 'CHANGED_SINCE_VIEWED', 'This price was already decided');
      // Leaf already paid at one price must not be shown another price for the same day.
      const past = price.validFrom < colomboDay();
      if (status === 'APPROVED' && past && (await this.inForce(price.factoryId, price.validFrom, session)) !== null) {
        throw new ApiError(409, 'PRICE_ALREADY_IN_FORCE', 'Another price already covers that date');
      }
      await this.prices.updateOne({ _id: price._id }, { $set: { status, decidedBy: actor.id } }, { session });
      await this.audit.record(
        { actorId: actor.id, factoryId: price.factoryId, action: `price.${status.toLowerCase()}`, targetId: price._id },
        session,
      );
      return { ...price, status };
    });
  }

  view = view;
}
