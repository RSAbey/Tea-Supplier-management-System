import { ROLES } from '@tea/shared';
import { Schema, Types, type InferSchemaType } from 'mongoose';

const options = { autoIndex: false, autoCreate: false, strict: 'throw', versionKey: false } as const;
const oid = Schema.Types.ObjectId;

/** GeoJSON order is longitude first. Convert only with the helpers in geo-json.ts. */
const point = new Schema(
  {
    type: { type: String, enum: ['Point'], required: true },
    coordinates: { type: [Number], required: true },
  },
  { _id: false },
);

export const factorySchema = new Schema(
  {
    name: { type: String, required: true },
    code: { type: String, required: true },
    location: { type: point, required: true },
    settings: {
      sackWeightGrams: { type: Number, required: true },
      toleranceGrams: { type: Number, required: true },
      toleranceBasisPoints: { type: Number, required: true },
      suggestWithinMetres: { type: Number, required: true },
    },
  },
  { ...options, collection: 'factories' },
);
factorySchema.index({ code: 1 }, { unique: true });

export const userSchema = new Schema(
  {
    role: { type: String, enum: ROLES, required: true },
    name: { type: String, required: true },
    nameKey: { type: String, required: true },
    nic: { type: String, required: true },
    mobile: { type: String, required: true },
    memberNo: { type: String, default: null },
    factoryIds: { type: [oid], required: true },
    active: { type: Boolean, default: true },
    passwordHash: { type: String, required: true, select: false },
    mustChangePassword: { type: Boolean, default: true },
    temporaryUntil: { type: Date, default: null },
  },
  { ...options, collection: 'users' },
);
userSchema.index({ nic: 1 }, { unique: true });
userSchema.index({ mobile: 1 }, { unique: true });
userSchema.index({ memberNo: 1 }, { unique: true, partialFilterExpression: { memberNo: { $type: 'string' } } });
userSchema.index({ factoryIds: 1, role: 1, nameKey: 1 });

/** Shares its _id with the supplier's user. */
export const supplierSchema = new Schema(
  {
    _id: { type: oid, required: true },
    factoryId: { type: oid, required: true },
    location: { type: point, required: true },
    collectorId: { type: oid, default: null },
  },
  { ...options, collection: 'suppliers' },
);
supplierSchema.index({ collectorId: 1 });

/** Shares its _id with the collector's user. */
export const collectorSchema = new Schema(
  {
    _id: { type: oid, required: true },
    factoryId: { type: oid, required: true },
    vehicle: {
      number: { type: String, required: true },
      capacityGrams: { type: Number, required: true },
    },
    bank: {
      bankName: { type: String, required: true },
      branch: { type: String, required: true },
      accountName: { type: String, required: true },
      accountNumber: { type: String, required: true },
    },
    route: [new Schema({ name: { type: String, required: true }, location: { type: point, required: true } }, { _id: false })],
  },
  { ...options, collection: 'collectors' },
);
collectorSchema.index({ factoryId: 1 });
collectorSchema.index({ 'vehicle.number': 1 }, { unique: true });

export const counterSchema = new Schema(
  { _id: { type: String, required: true }, value: { type: Number, required: true } },
  { ...options, collection: 'counters' },
);

export const sessionSchema = new Schema(
  {
    _id: { type: String, required: true },
    userId: { type: oid, required: true },
    expiresAt: { type: Date, required: true },
  },
  { ...options, collection: 'sessions' },
);
sessionSchema.index({ userId: 1 });
sessionSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

export const attemptSchema = new Schema(
  {
    _id: { type: String, required: true },
    count: { type: Number, required: true },
    expiresAt: { type: Date, required: true },
  },
  { ...options, collection: 'signInAttempts' },
);
attemptSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

const reading = {
  grossGrams: { type: Number, required: true },
  sackCount: { type: Number, required: true },
  at: { type: Date, required: true },
  by: { type: oid, required: true },
};
const partyReading = new Schema({ ...reading, key: { type: String, required: true } }, { _id: false });
const deduction = new Schema({ grams: Number, basisPoints: Number }, { _id: false });
const factoryReading = new Schema(
  { ...reading, water: { type: deduction, required: true }, unfit: { type: deduction, required: true } },
  { _id: false },
);

export const deliverySchema = new Schema(
  {
    factoryId: { type: oid, required: true },
    supplierId: { type: oid, required: true },
    collectorId: { type: oid, default: null },
    businessDate: { type: String, required: true },
    status: { type: String, enum: ['REPORTED', 'WEIGHED', 'CONFIRMED'], required: true },
    /** True until confirmed. A unique index allows one open delivery per supplier per day. */
    open: { type: Boolean, required: true },
    revision: { type: Number, required: true },
    supplierReading: { type: partyReading, default: null },
    collectorReading: { type: partyReading, default: null },
    factoryReading: { type: factoryReading, default: null },
    /** The factory's settings when it was weighed, so later changes never alter an old bill. */
    settings: {
      type: new Schema(
        { sackWeightGrams: Number, toleranceGrams: Number, toleranceBasisPoints: Number },
        { _id: false },
      ),
      default: null,
    },
    reconciliation: {
      type: new Schema(
        {
          status: { type: String, enum: ['MATCHED', 'WITHIN_TOLERANCE', 'MISMATCH', 'SINGLE_READING'] },
          differenceGrams: Number,
          toleranceGrams: Number,
          proposedGrams: Number,
        },
        { _id: false },
      ),
      default: null,
    },
    weights: {
      type: new Schema(
        {
          grossGrams: Number,
          sackCount: Number,
          sackTotalGrams: Number,
          waterGrams: Number,
          unfitGrams: Number,
          netGrams: Number,
        },
        { _id: false },
      ),
      default: null,
    },
    centsPerKg: { type: Number, default: null },
    amountCents: { type: Number, default: null },
    reason: { type: String, default: null },
    confirmedBy: { type: oid, default: null },
  },
  { ...options, collection: 'deliveries' },
);
deliverySchema.index({ supplierId: 1, businessDate: 1 }, { unique: true, partialFilterExpression: { open: true } });
deliverySchema.index({ supplierId: 1, _id: -1 });
deliverySchema.index({ collectorId: 1, _id: -1 });
deliverySchema.index({ factoryId: 1, businessDate: 1, _id: -1 });
deliverySchema.index({ 'supplierReading.key': 1 }, { unique: true, partialFilterExpression: { 'supplierReading.key': { $type: 'string' } } });
deliverySchema.index({ 'collectorReading.key': 1 }, { unique: true, partialFilterExpression: { 'collectorReading.key': { $type: 'string' } } });

export const priceSchema = new Schema(
  {
    factoryId: { type: oid, required: true },
    centsPerKg: { type: Number, required: true },
    validFrom: { type: String, required: true },
    season: { type: String, default: '' },
    status: { type: String, enum: ['PROPOSED', 'APPROVED', 'REJECTED'], required: true },
    proposedBy: { type: oid, required: true },
    decidedBy: { type: oid, default: null },
  },
  { ...options, collection: 'leafPrices' },
);
priceSchema.index({ factoryId: 1, validFrom: -1 }, { unique: true, partialFilterExpression: { status: 'APPROVED' } });
priceSchema.index({ factoryId: 1, _id: -1 });

/** One per supplier. Balances are a cache of the ledger entries. */
export const accountSchema = new Schema(
  {
    _id: { type: oid, required: true },
    factoryId: { type: oid, required: true },
    payableCents: { type: Number, required: true },
    creditCents: { type: Number, required: true },
    version: { type: Number, required: true },
  },
  { ...options, collection: 'supplierAccounts' },
);

/** Append-only. A mistake is corrected with a reversing entry. */
export const ledgerSchema = new Schema(
  {
    supplierId: { type: oid, required: true },
    factoryId: { type: oid, required: true },
    type: { type: String, enum: ['DELIVERY', 'DELIVERY_REVERSAL'], required: true },
    payableDelta: { type: Number, required: true },
    creditDelta: { type: Number, required: true },
    deliveryId: { type: oid, required: true },
    businessDate: { type: String, required: true },
    idempotencyKey: { type: String, required: true },
    at: { type: Date, required: true },
    by: { type: oid, required: true },
  },
  { ...options, collection: 'ledgerEntries' },
);
ledgerSchema.index({ idempotencyKey: 1 }, { unique: true });
ledgerSchema.index({ supplierId: 1, _id: -1 });

export const auditSchema = new Schema(
  {
    at: { type: Date, required: true },
    actorId: { type: oid, required: true },
    factoryId: { type: oid, default: null },
    action: { type: String, required: true },
    targetId: { type: oid, required: true },
    details: { type: Schema.Types.Mixed, default: null },
  },
  { ...options, collection: 'auditLogs' },
);
auditSchema.index({ targetId: 1, _id: -1 });
auditSchema.index({ factoryId: 1, _id: -1 });

type Doc<S> = InferSchemaType<S> & { _id: Types.ObjectId };
export type Factory = Doc<typeof factorySchema>;
export type User = Doc<typeof userSchema>;
export type Supplier = Doc<typeof supplierSchema>;
export type Collector = Doc<typeof collectorSchema>;
export type Delivery = Doc<typeof deliverySchema>;
export type LeafPrice = Doc<typeof priceSchema>;
export type Account = Doc<typeof accountSchema>;
export type LedgerEntry = Doc<typeof ledgerSchema>;

export const MODELS = [
  { name: 'Factory', schema: factorySchema },
  { name: 'User', schema: userSchema },
  { name: 'Supplier', schema: supplierSchema },
  { name: 'Collector', schema: collectorSchema },
  { name: 'Counter', schema: counterSchema },
  { name: 'Session', schema: sessionSchema },
  { name: 'Attempt', schema: attemptSchema },
  { name: 'Delivery', schema: deliverySchema },
  { name: 'LeafPrice', schema: priceSchema },
  { name: 'Account', schema: accountSchema },
  { name: 'LedgerEntry', schema: ledgerSchema },
  { name: 'Audit', schema: auditSchema },
];
