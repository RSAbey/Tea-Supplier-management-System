import { Injectable } from '@nestjs/common';
import { InjectConnection, InjectModel } from '@nestjs/mongoose';
import { DEFAULT_NEAR_METRES, DEFAULT_SACK_WEIGHT_GRAMS, DEFAULT_TOLERANCE_GRAMS } from '@tea/shared';
import type { FactoryInput, FactorySettingsInput, FactoryView } from '@tea/shared';
import type { Connection, Model, Types } from 'mongoose';
import { factoryScope, type Actor } from '../auth/actor.ts';
import { notFound } from '../common/api-error.ts';
import { AuditService } from '../database/audit.service.ts';
import { fromGeoJson, toGeoJson } from '../database/geo-json.ts';
import type { Factory } from '../database/schemas.ts';

const DEFAULT_SETTINGS: FactorySettingsInput = {
  sackWeightGrams: DEFAULT_SACK_WEIGHT_GRAMS,
  toleranceGrams: DEFAULT_TOLERANCE_GRAMS,
  toleranceBasisPoints: 0,
  suggestWithinMetres: 3000,
  nearMetres: DEFAULT_NEAR_METRES,
};

const view = (factory: Factory): FactoryView => ({
  id: factory._id.toHexString(),
  name: factory.name,
  code: factory.code,
  location: fromGeoJson(factory.location),
  // Factories saved before this setting existed use the default.
  settings: { ...factory.settings!, nearMetres: factory.settings!.nearMetres ?? DEFAULT_NEAR_METRES },
});

@Injectable()
export class FactoriesService {
  constructor(
    @InjectConnection() private readonly connection: Connection,
    @InjectModel('Factory') private readonly factories: Model<Factory>,
    private readonly audit: AuditService,
  ) {}

  async list(actor: Actor): Promise<FactoryView[]> {
    const scope = factoryScope(actor);
    const rows = await this.factories.find(scope ? { _id: { $in: scope } } : {}).sort({ name: 1 }).lean<Factory[]>();
    return rows.map(view);
  }

  async get(id: Types.ObjectId | string): Promise<Factory> {
    const factory = await this.factories.findById(id).lean<Factory>();
    if (!factory) throw notFound('Factory');
    return factory;
  }

  async create(actor: Actor, input: FactoryInput): Promise<FactoryView> {
    return this.connection.transaction(async (session) => {
      const [factory] = await this.factories.create(
        [{ ...input, location: toGeoJson(input.location), settings: DEFAULT_SETTINGS }],
        { session },
      );
      const factoryId = factory!._id;
      await this.audit.record({ actorId: actor.id, factoryId, action: 'factory.created', targetId: factoryId }, session);
      return view(factory!.toObject<Factory>());
    });
  }

  async updateSettings(actor: Actor, id: string, settings: FactorySettingsInput): Promise<FactoryView> {
    return this.connection.transaction(async (session) => {
      const before = await this.factories
        .findByIdAndUpdate(id, { $set: { settings } }, { session, returnDocument: 'before' })
        .lean<Factory>();
      if (!before) throw notFound('Factory');
      await this.audit.record(
        {
          actorId: actor.id,
          factoryId: before._id,
          action: 'factory.settings',
          targetId: before._id,
          details: { before: before.settings, after: settings },
        },
        session,
      );
      return view({ ...before, settings });
    });
  }
}
