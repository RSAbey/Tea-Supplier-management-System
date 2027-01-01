import { Injectable } from '@nestjs/common';
import { InjectConnection, InjectModel } from '@nestjs/mongoose';
import type {
  CollectorInput,
  CollectorView,
  Page,
  PeopleQuery,
  PersonView,
  Role,
  RoundSupplier,
  StaffInput,
  SupplierInput,
  SupplierUpdate,
  SupplierView,
} from '@tea/shared';
import { Types, type ClientSession, type Connection, type Model } from 'mongoose';
import { assertFactory, factoryScope, type Actor } from '../auth/actor.ts';
import { AuthService } from '../auth/auth.service.ts';
import { temporaryPassword } from '../auth/passwords.ts';
import { notAllowed, notFound } from '../common/api-error.ts';
import { before, toPage } from '../common/page.ts';
import { AuditService } from '../database/audit.service.ts';
import { fromGeoJson, toGeoJson } from '../database/geo-json.ts';
import type { Collector, Factory, Supplier, User } from '../database/schemas.ts';
import { FactoriesService } from '../factories/factories.service.ts';
import { collectorView, personView, supplierView } from './views.ts';

const nameKey = (name: string) => name.toLowerCase();
const escapeRegex = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const MEMBER_LETTER = { SUPPLIER: 'S', COLLECTOR: 'C', FACTORY_STAFF: 'E' } as const;

/**
 * What a typed search matches, so that suggestions can start from the first letter.
 *
 * A member number must match from its start, never anywhere inside it: every number in a
 * factory shares the same letters, so "s" would otherwise return everybody and the
 * suggestions would say nothing. Bare digits are matched against the counted part alone,
 * because staff read "4" off a book, not "MK-S0004".
 */
function matches(q: string) {
  const text = escapeRegex(q);
  return [
    // The start of any word of the name, so a surname is enough.
    { nameKey: { $regex: `(^|\\s)${text.toLowerCase()}` } },
    { memberNo: { $regex: `^${text.toUpperCase()}` } },
    ...(/^\d+$/.test(q) ? [{ memberNo: { $regex: `^[^0-9]*0*${text}$` } }] : []),
  ];
}

@Injectable()
export class PeopleService {
  constructor(
    @InjectConnection() private readonly connection: Connection,
    @InjectModel('User') private readonly users: Model<User>,
    @InjectModel('Supplier') private readonly suppliers: Model<Supplier>,
    @InjectModel('Collector') private readonly collectors: Model<Collector>,
    @InjectModel('Counter') private readonly counters: Model<{ _id: string; value: number }>,
    private readonly factories: FactoriesService,
    private readonly auth: AuthService,
    private readonly audit: AuditService,
  ) {}

  async registerStaff(actor: Actor, input: StaffInput): Promise<PersonView> {
    const { factory, password } = await this.prepare(actor, input);
    return this.connection.transaction(async (session) =>
      personView(await this.createUser(actor, 'FACTORY_STAFF', input, factory, password, session)),
    );
  }

  async registerSupplier(actor: Actor, input: SupplierInput): Promise<SupplierView> {
    const { factory, password } = await this.prepare(actor, input);
    await this.assertCollector(input.collectorId, factory._id);
    return this.connection.transaction(async (session) => {
      const user = await this.createUser(actor, 'SUPPLIER', input, factory, password, session);
      const [supplier] = await this.suppliers.create(
        [
          {
            _id: user._id,
            factoryId: factory._id,
            location: toGeoJson(input.location),
            collectorId: input.collectorId && new Types.ObjectId(input.collectorId),
          },
        ],
        { session },
      );
      return supplierView(user, supplier!.toObject<Supplier>());
    });
  }

  async registerCollector(actor: Actor, input: CollectorInput): Promise<CollectorView> {
    const { factory, password } = await this.prepare(actor, input);
    return this.connection.transaction(async (session) => {
      const user = await this.createUser(actor, 'COLLECTOR', input, factory, password, session);
      const [collector] = await this.collectors.create(
        [
          {
            _id: user._id,
            factoryId: factory._id,
            vehicle: input.vehicle,
            bank: input.bank,
            route: input.route.map((stop) => ({ name: stop.name, location: toGeoJson(stop.location) })),
          },
        ],
        { session },
      );
      return collectorView(user, collector!.toObject<Collector>());
    });
  }

  async updateSupplier(actor: Actor, id: string, input: SupplierUpdate): Promise<SupplierView> {
    const supplier = await this.supplier(id);
    assertFactory(actor, supplier.factoryId);
    if (input.collectorId) await this.assertCollector(input.collectorId, supplier.factoryId);
    const change = {
      ...(input.location && { location: toGeoJson(input.location) }),
      ...(input.collectorId !== undefined && {
        collectorId: input.collectorId && new Types.ObjectId(input.collectorId),
      }),
    };
    await this.connection.transaction(async (session) => {
      await this.suppliers.updateOne({ _id: supplier._id }, { $set: change }, { session });
      await this.audit.record(
        { actorId: actor.id, factoryId: supplier.factoryId, action: 'supplier.updated', targetId: supplier._id, details: { fields: Object.keys(change) } },
        session,
      );
    });
    const user = await this.users.findById(id).lean<User>();
    return supplierView(user!, await this.supplier(id));
  }

  listStaff(actor: Actor, query: PeopleQuery): Promise<Page<PersonView>> {
    return this.list(actor, 'FACTORY_STAFF', query, async (users) => users.map(personView));
  }

  listSuppliers(actor: Actor, query: PeopleQuery): Promise<Page<SupplierView>> {
    return this.list(actor, 'SUPPLIER', query, async (users) => {
      const rows = await this.suppliers.find({ _id: { $in: users.map((u) => u._id) } }).lean<Supplier[]>();
      const byId = new Map(rows.map((row) => [row._id.toHexString(), row]));
      return users.map((user) => supplierView(user, byId.get(user._id.toHexString())!));
    });
  }

  listCollectors(actor: Actor, query: PeopleQuery): Promise<Page<CollectorView>> {
    return this.list(actor, 'COLLECTOR', query, async (users) => {
      const rows = await this.collectors.find({ _id: { $in: users.map((u) => u._id) } }).lean<Collector[]>();
      const byId = new Map(rows.map((row) => [row._id.toHexString(), row]));
      return users.map((user) => collectorView(user, byId.get(user._id.toHexString())!));
    });
  }

  /** The suppliers on the signed-in collector's round. */
  async round(actor: Actor): Promise<RoundSupplier[]> {
    const suppliers = await this.suppliers.find({ collectorId: actor.id }).lean<Supplier[]>();
    const users = await this.users
      .find({ _id: { $in: suppliers.map((s) => s._id) }, active: true })
      .sort({ nameKey: 1 })
      .lean<User[]>();
    const byId = new Map(suppliers.map((s) => [s._id.toHexString(), s]));
    return users.map((user) => ({
      id: user._id.toHexString(),
      memberNo: user.memberNo!,
      name: user.name,
      mobile: user.mobile,
      location: fromGeoJson(byId.get(user._id.toHexString())!.location),
    }));
  }

  /** Puts the NIC back as a temporary password and signs the person out everywhere. */
  async resetPassword(actor: Actor, id: string): Promise<void> {
    const user = await this.manageable(actor, id);
    const password = await temporaryPassword(user.nic);
    await this.connection.transaction(async (session) => {
      await this.users.updateOne({ _id: user._id }, { $set: password }, { session });
      await this.auth.endSessions(user._id, session);
      await this.audit.record(
        { actorId: actor.id, factoryId: user.factoryIds[0] ?? null, action: 'password.reset', targetId: user._id },
        session,
      );
    });
  }

  async setActive(actor: Actor, id: string, active: boolean): Promise<PersonView> {
    const user = await this.manageable(actor, id);
    await this.connection.transaction(async (session) => {
      await this.users.updateOne({ _id: user._id }, { $set: { active } }, { session });
      if (!active) await this.auth.endSessions(user._id, session);
      await this.audit.record(
        { actorId: actor.id, factoryId: user.factoryIds[0] ?? null, action: active ? 'user.activated' : 'user.deactivated', targetId: user._id },
        session,
      );
    });
    return personView({ ...user, active });
  }

  async supplier(id: Types.ObjectId | string): Promise<Supplier> {
    const supplier = await this.suppliers.findById(id).lean<Supplier>();
    if (!supplier) throw notFound('Supplier');
    return supplier;
  }

  /** Name, member number and phone for each id, for lists. */
  async labels(ids: Types.ObjectId[]): Promise<Map<string, { name: string; memberNo: string; mobile: string }>> {
    const users = await this.users.find({ _id: { $in: ids } }, { name: 1, memberNo: 1, mobile: 1 }).lean<User[]>();
    return new Map(users.map((u) => [u._id.toHexString(), { name: u.name, memberNo: u.memberNo ?? '', mobile: u.mobile }]));
  }

  async collector(id: Types.ObjectId | string): Promise<Collector> {
    const collector = await this.collectors.findById(id).lean<Collector>();
    if (!collector) throw notFound('Collector');
    return collector;
  }

  /** Makes this transaction wait its turn with any other one planning the same collector's day. */
  async lockPlan(collectorId: Types.ObjectId, session: ClientSession): Promise<void> {
    await this.collectors.updateOne({ _id: collectorId }, { $inc: { planVersion: 1 } }, { session });
  }

  /** Active collectors of a factory, with their routes. */
  async activeCollectors(factoryId: string): Promise<{ user: User; collector: Collector }[]> {
    const collectors = await this.collectors.find({ factoryId }).lean<Collector[]>();
    const users = await this.users.find({ _id: { $in: collectors.map((c) => c._id) }, active: true }).lean<User[]>();
    const byId = new Map(users.map((u) => [u._id.toHexString(), u]));
    return collectors.flatMap((collector) => {
      const user = byId.get(collector._id.toHexString());
      return user ? [{ user, collector }] : [];
    });
  }

  private async list<T>(
    actor: Actor,
    role: Role,
    { factoryId, q, cursor, limit }: PeopleQuery,
    load: (users: User[]) => Promise<T[]>,
  ): Promise<Page<T>> {
    const scope = factoryScope(actor, factoryId);
    const users = await this.users
      .find({
        role,
        ...(scope && { factoryIds: { $in: scope } }),
        ...(q ? { $or: matches(q) } : {}),
        ...before(cursor),
      })
      .sort({ _id: -1 })
      .limit(limit + 1)
      .lean<User[]>();
    const page = toPage(users, limit, (user) => user);
    return { items: await load(page.items), nextCursor: page.nextCursor };
  }

  private async prepare(actor: Actor, input: { factoryId: string; nic: string }) {
    assertFactory(actor, input.factoryId);
    const factory = await this.factories.get(input.factoryId);
    // Hashing is slow on purpose, so it happens before the transaction opens.
    return { factory, password: await temporaryPassword(input.nic) };
  }

  private async createUser(
    actor: Actor,
    role: keyof typeof MEMBER_LETTER,
    input: { name: string; nic: string; mobile: string },
    factory: Factory,
    password: Awaited<ReturnType<typeof temporaryPassword>>,
    session: ClientSession,
  ): Promise<User> {
    const prefix = `${factory.code}-${MEMBER_LETTER[role]}`;
    const counter = await this.counters
      .findOneAndUpdate({ _id: prefix }, { $inc: { value: 1 } }, { upsert: true, returnDocument: 'after', session })
      .lean<{ value: number }>();
    const { name, nic, mobile } = input;
    const [user] = await this.users.create(
      [
        {
          role,
          name,
          nameKey: nameKey(name),
          nic,
          mobile,
          memberNo: `${prefix}${String(counter!.value).padStart(4, '0')}`,
          factoryIds: [factory._id],
          ...password,
        },
      ],
      { session },
    );
    await this.audit.record(
      { actorId: actor.id, factoryId: factory._id, action: 'user.registered', targetId: user!._id, details: { role } },
      session,
    );
    return user!.toObject<User>();
  }

  private async assertCollector(id: string | null, factoryId: Types.ObjectId): Promise<void> {
    if (id && !(await this.collectors.exists({ _id: id, factoryId }))) throw notFound('Collector');
  }

  /** Staff look after suppliers and collectors of their factory. Admins also look after staff. */
  private async manageable(actor: Actor, id: string): Promise<User> {
    const user = await this.users.findById(id).lean<User>();
    if (!user) throw notFound('Person');
    if (user.role === 'ADMIN' || (user.role === 'FACTORY_STAFF' && actor.role !== 'ADMIN')) throw notAllowed();
    if (actor.role !== 'ADMIN') assertFactory(actor, user.factoryIds[0]!);
    return user;
  }
}

export { nameKey };
