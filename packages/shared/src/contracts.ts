/** Request shapes (validated by the API, reused by the forms) and response shapes. */
import { z } from 'zod';
import type { GeoPoint } from './geo.ts';
import { normaliseNic } from './nic.ts';
import { normaliseMobile } from './phone.ts';
import type { Reconciliation } from './reconcile.ts';
import type { Cents, Grams } from './units.ts';
import type { Deduction, WeightBreakdown } from './weights.ts';

export const ROLES = ['ADMIN', 'FACTORY_STAFF', 'SUPPLIER', 'COLLECTOR'] as const;
export type Role = (typeof ROLES)[number];

const normalised = (normalise: (input: string) => string | null, message: string) =>
  z.string().max(40).transform((input, ctx) => {
    const value = normalise(input);
    if (value === null) {
      ctx.addIssue({ code: 'custom', message });
      return z.NEVER;
    }
    return value;
  });

const nic = normalised(normaliseNic, 'Enter a valid NIC number');
const mobile = normalised(normaliseMobile, 'Enter a valid mobile number');
const name = z.string().trim().min(2, 'Enter a name').max(100);
const id = z.string().regex(/^[0-9a-f]{24}$/, 'Invalid id');
const day = z.iso.date('Use a real date, as YYYY-MM-DD');
const deduction = z.union([
  z.strictObject({ grams: z.int().min(0).max(10_000_000) }),
  z.strictObject({ basisPoints: z.int().min(0).max(10_000) }),
]);
const reason = z.string().trim().min(3, 'Write a short reason').max(500);
const grossWeight = z.int().min(100, 'Enter the weight').max(10_000_000);
const sackCount = z.int().min(0).max(500);

/** Bounding box of Sri Lanka: catches swapped or mistyped coordinates. */
export const geoPoint = z.object({
  lat: z.number().min(5.8).max(10),
  lng: z.number().min(79.4).max(82),
});

export const loginInput = z.object({
  identifier: z.string().trim().min(1).max(40),
  password: z.string().min(1).max(200),
  client: z.enum(['web', 'mobile']),
});
export const changePasswordInput = z.object({
  currentPassword: z.string().min(1).max(200),
  newPassword: z.string().min(8, 'Use at least 8 characters').max(200),
});

export const DEFAULT_NEAR_METRES = 1000;
export const factoryInput = z.object({
  name,
  code: z.string().trim().toUpperCase().regex(/^[A-Z]{2,5}$/, 'Use 2 to 5 letters'),
  location: geoPoint,
});
export const factorySettingsInput = z.object({
  sackWeightGrams: z.int().min(0).max(10_000),
  toleranceGrams: z.int().min(0).max(100_000),
  toleranceBasisPoints: z.int().min(0).max(2_000),
  /** Collectors further than this from a new supplier are not suggested. */
  suggestWithinMetres: z.int().min(100).max(50_000),
  /** Suppliers are told when the collector is this close. */
  nearMetres: z.int().min(100).max(10_000).default(DEFAULT_NEAR_METRES),
});

const person = { name, nic, mobile };
export const staffInput = z.object({ ...person, factoryId: id });

export const supplierInput = z.object({
  ...person,
  factoryId: id,
  location: geoPoint,
  collectorId: id.nullable(),
});
export const supplierUpdate = z.object({ location: geoPoint, collectorId: id.nullable() }).partial();

export const collectorInput = z.object({
  ...person,
  factoryId: id,
  vehicle: z.object({
    number: z.string().trim().toUpperCase().min(4).max(15),
    capacityGrams: z.int().min(10_000).max(20_000_000),
  }),
  bank: z.object({
    bankName: z.string().trim().min(2).max(60),
    branch: z.string().trim().min(2).max(60),
    accountName: name,
    accountNumber: z.string().trim().regex(/^\d{5,20}$/, 'Use digits only'),
  }),
  route: z
    .array(z.object({ name: z.string().trim().min(1).max(80), location: geoPoint }))
    .min(2, 'Add at least a start and an end')
    .max(50),
});

export const readingInput = z.object({
  /** Collectors say whose leaf it is. Ignored for suppliers, who report only their own. */
  supplierId: id.optional(),
  grossGrams: grossWeight,
  sackCount,
  /** Empty sacks the collector handed over at this stop. */
  sacksGiven: sackCount.optional(),
  /**
   * How long the phone kept this before it could send it. An age, not a time of day,
   * because the clock on a phone may be wrong.
   */
  secondsAgo: z.int().min(0).optional(),
});

export const pickupInput = z.object({
  sacksRequested: sackCount,
  /** Only for this day. Left out to use the registered place. */
  location: geoPoint.optional(),
});
export const assignPickupInput = z.object({ collectorId: id });
export const startTripInput = z.object({
  /** One line for every supplier who asked for sacks. */
  load: z
    .array(z.object({ pickupId: id, loaded: z.boolean(), reason: reason.optional() }))
    .max(500)
    .refine((lines) => lines.every((line) => line.loaded || line.reason), 'Say why it was not loaded'),
});
export const MISSED_REASONS = ['NOBODY_THERE', 'NO_LEAVES', 'ROAD_CLOSED', 'NO_ROOM'] as const;
export const missedInput = z.object({ reason: z.enum(MISSED_REASONS) });
export const PROBLEM_TYPES = ['BREAKDOWN', 'ROAD', 'DELAY', 'WEATHER', 'CANNOT_COME'] as const;
export const problemInput = z.object({ type: z.enum(PROBLEM_TYPES), note: z.string().trim().max(300).default('') });
export const positionsInput = z.object({
  points: z
    .array(geoPoint.extend({ recordedAt: z.iso.datetime() }))
    .min(1)
    .max(500),
});
export const pickupsQuery = z.object({ factoryId: id.optional() });
export const weighInput = z.object({
  supplierId: id,
  /** Today or yesterday, for leaf that arrives late and is weighed after midnight. */
  businessDate: day,
  grossGrams: grossWeight,
  sackCount,
  water: deduction,
  unfit: deduction,
});
export const confirmInput = z.object({
  /** The revision on screen. If anything changed since, staff must look again. */
  revision: z.int().min(0),
  /** Left out to accept the proposed weight. Otherwise one of the readings, with a reason. */
  agreedGrossGrams: grossWeight.optional(),
  reason: reason.optional(),
});
export const correctionInput = z.object({
  revision: z.int().min(0),
  grossGrams: grossWeight,
  sackCount,
  water: deduction,
  unfit: deduction,
  reason,
});

export const priceInput = z.object({
  factoryId: id,
  centsPerKg: z.int().min(100, 'Enter the price').max(1_000_000),
  validFrom: day,
  season: z.string().trim().max(60).default(''),
});
export const activeInput = z.object({ active: z.boolean() });

export const suggestCollectorsQuery = z.object({
  factoryId: id,
  lat: z.coerce.number().pipe(geoPoint.shape.lat),
  lng: z.coerce.number().pipe(geoPoint.shape.lng),
});
const page = {
  cursor: id.optional(),
  limit: z.coerce.number().int().min(1).max(100).default(50),
};
export const factoryQuery = z.object({ factoryId: id.optional() });
export const peopleQuery = z.object({
  factoryId: id.optional(),
  /** Matches the start of a name or any part of a member number. */
  q: z.string().trim().max(60).optional(),
  ...page,
});
export const deliveriesQuery = z.object({
  factoryId: id.optional(),
  from: day.optional(),
  to: day.optional(),
  /** OPEN means not yet confirmed. */
  status: z.enum(['OPEN', 'CONFIRMED']).optional(),
  supplierId: id.optional(),
  ...page,
});
export const summaryQuery = z.object({
  factoryId: id.optional(),
  from: day.optional(),
  to: day.optional(),
});

export type PickupInput = z.infer<typeof pickupInput>;
export type StartTripInput = z.infer<typeof startTripInput>;
export type MissedReason = (typeof MISSED_REASONS)[number];
export type ProblemType = (typeof PROBLEM_TYPES)[number];
export type ProblemInput = z.infer<typeof problemInput>;
export type PositionsInput = z.infer<typeof positionsInput>;
export type PickupsQuery = z.infer<typeof pickupsQuery>;
export type LoginInput = z.infer<typeof loginInput>;
export type ChangePasswordInput = z.infer<typeof changePasswordInput>;
export type FactoryInput = z.infer<typeof factoryInput>;
export type FactorySettingsInput = z.infer<typeof factorySettingsInput>;
export type StaffInput = z.infer<typeof staffInput>;
export type SupplierInput = z.infer<typeof supplierInput>;
export type SupplierUpdate = z.infer<typeof supplierUpdate>;
export type CollectorInput = z.infer<typeof collectorInput>;
export type ReadingInput = z.infer<typeof readingInput>;
export type WeighInput = z.infer<typeof weighInput>;
export type ConfirmInput = z.infer<typeof confirmInput>;
export type SuggestCollectorsQuery = z.infer<typeof suggestCollectorsQuery>;
export type CorrectionInput = z.infer<typeof correctionInput>;
export type PriceInput = z.infer<typeof priceInput>;
export type PeopleQuery = z.infer<typeof peopleQuery>;
export type DeliveriesQuery = z.infer<typeof deliveriesQuery>;
export type SummaryQuery = z.infer<typeof summaryQuery>;

export interface Page<T> {
  items: T[];
  nextCursor: string | null;
}

export interface UserView {
  id: string;
  role: Role;
  name: string;
  mobile: string;
  /** What suppliers and collectors can sign in with if they share a phone. */
  memberNo: string | null;
  factoryIds: string[];
  mustChangePassword: boolean;
}
export interface LoginResult {
  user: UserView;
  /** Mobile only. The website gets an HttpOnly cookie that scripts cannot read. */
  token?: string;
}
export interface FactoryView {
  id: string;
  name: string;
  code: string;
  location: GeoPoint;
  settings: FactorySettingsInput;
}
export interface PersonView extends UserView {
  /** Masked to the last four characters. */
  nic: string;
  active: boolean;
}
export interface SupplierView extends PersonView {
  location: GeoPoint;
  collectorId: string | null;
}
export interface CollectorView extends PersonView {
  vehicle: CollectorInput['vehicle'];
  /** Account number is masked to its last four digits. */
  bank: CollectorInput['bank'];
  route: CollectorInput['route'];
}
/** What a collector may see of the suppliers on their round. */
export interface RoundSupplier {
  id: string;
  memberNo: string;
  name: string;
  mobile: string;
  location: GeoPoint;
}
export interface CollectorSuggestion {
  id: string;
  name: string;
  vehicleNumber: string;
  distanceMetres: number;
  averageDailyGrams: Grams;
  capacityGrams: Grams;
}

export type DeliveryStatus = 'REPORTED' | 'WEIGHED' | 'CONFIRMED';
export interface ReadingView {
  grossGrams: Grams;
  sackCount: number;
}
export interface DeliveryView {
  id: string;
  businessDate: string;
  factoryId: string;
  supplierId: string;
  supplierName: string;
  supplierMemberNo: string;
  collectorId: string | null;
  status: DeliveryStatus;
  revision: number;
  /** Until the factory confirms, suppliers and collectors see only their own reading. */
  supplierReading: ReadingView | null;
  collectorReading: ReadingView | null;
  factoryReading: (ReadingView & { water: Deduction; unfit: Deduction }) | null;
  reconciliation: Reconciliation | null;
  /** Set once confirmed. */
  weights: WeightBreakdown | null;
  centsPerKg: Cents | null;
  /** Null after confirmation means the price is still pending. */
  amountCents: Cents | null;
  reason: string | null;
}

export type PriceStatus = 'PROPOSED' | 'APPROVED' | 'REJECTED';
export interface PriceView {
  id: string;
  factoryId: string;
  centsPerKg: Cents;
  validFrom: string;
  season: string;
  status: PriceStatus;
}
export interface AccountView {
  payableCents: Cents;
  creditCents: Cents;
}
export interface FactorySummary {
  factoryId: string;
  factoryName: string;
  deliveries: number;
  confirmed: number;
  waiting: number;
  mismatches: number;
  pricePending: number;
  netGrams: Grams;
  amountCents: Cents;
}

export type PickupStatus = 'REQUESTED' | 'ON_THE_WAY' | 'COLLECTED' | 'MISSED' | 'CANCELLED';
export interface PickupView {
  id: string;
  businessDate: string;
  status: PickupStatus;
  supplierId: string;
  supplierName: string;
  supplierMemberNo: string;
  supplierMobile: string;
  collectorId: string;
  location: GeoPoint;
  sacksRequested: number;
  /** Null until the trip starts. */
  sacksLoaded: number | null;
  missedReason: MissedReason | null;
}
export interface Position extends GeoPoint {
  recordedAt: string;
}
/** What a supplier sees about today. */
export interface MyPickup {
  pickup: PickupView | null;
  collector: { name: string; mobile: string; vehicleNumber: string } | null;
  /** Only while the collector is still on the way to this supplier. */
  position: Position | null;
}
export interface TripView {
  id: string;
  collectorId: string;
  collectorName: string;
  collectorMobile: string;
  vehicleNumber: string;
  startedAt: string;
  position: Position | null;
  stops: PickupView[];
}
export interface MyTrip {
  /** Null before the trip starts. */
  trip: TripView | null;
  /** Requests waiting for the next trip. */
  waiting: PickupView[];
}
export interface ProblemView {
  id: string;
  collectorName: string;
  type: ProblemType;
  note: string;
  at: string;
}
export interface TodayOnTheRoad {
  trips: TripView[];
  waiting: PickupView[];
  problems: ProblemView[];
}

export const NOTICE_TYPES = [
  'TRIP_STARTED',
  'COLLECTOR_NEAR',
  'PICKUP_MISSED',
  'NEW_STOP',
  'TRIP_FINISHED',
  'PROBLEM_BREAKDOWN',
  'PROBLEM_ROAD',
  'PROBLEM_DELAY',
  'PROBLEM_WEATHER',
  'PROBLEM_CANNOT_COME',
  'WEIGHTS_DIFFER',
  'LEAF_CONFIRMED',
] as const;
export type NoticeType = (typeof NOTICE_TYPES)[number];
/** The app writes the sentence, in the reader's own language. */
export interface NoticeView {
  id: string;
  type: NoticeType;
  name: string;
  weight: string;
  at: string;
  read: boolean;
}
