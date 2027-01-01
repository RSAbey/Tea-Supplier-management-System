/**
 * Fills an empty development database with invented people. Place names are real
 * and coordinates are approximate. Goes through the same services as the API.
 */
import { getConnectionToken } from '@nestjs/mongoose';
import { colomboDay, type Role } from '@tea/shared';
import type { Connection, Types } from 'mongoose';
import type { Actor } from './auth/actor.ts';
import { hashPassword } from './auth/passwords.ts';
import { loadConfig } from './config.ts';
import { createApp } from './create-app.ts';
import { setupDatabase } from './database/setup.ts';
import type { User } from './database/schemas.ts';
import { DeliveriesService } from './deliveries/deliveries.service.ts';
import { FactoriesService } from './factories/factories.service.ts';
import { PeopleService } from './people/people.service.ts';
import { PricingService } from './pricing/pricing.service.ts';
import { TripsService } from './trips/trips.service.ts';

const SAMPLE_PASSWORD = 'tea-sample-2027';

const config = loadConfig();
if (config.NODE_ENV === 'production') throw new Error('Sample data must not go into production');
const app = await createApp(config);
const connection = app.get<Connection>(getConnectionToken());
await setupDatabase(connection);
const users = connection.models['User']!;
if (await users.exists({})) throw new Error(`${config.MONGODB_DB} already has people in it. Use an empty database`);

const actorFor = async (id: Types.ObjectId | string): Promise<Actor> => {
  const user = (await users.findById(id).lean<User>())!;
  return { id: user._id, role: user.role as Role, factoryIds: user.factoryIds, sessionId: '', user };
};
let person = 0;
/** Invented numbers: valid in form, and all from one obvious sequence. */
const identity = (name: string) => {
  person++;
  const n = String(person).padStart(4, '0');
  return { name, nic: `1980${String(100 + person)}${n}0`, mobile: `+9470000${n}` };
};
const at = (lat: number, lng: number) => ({ lat, lng });

const admin = identity('Sample Admin');
const adminDoc = await users.create({
  ...admin,
  role: 'ADMIN',
  nameKey: admin.name.toLowerCase(),
  factoryIds: [],
  passwordHash: await hashPassword(SAMPLE_PASSWORD),
  mustChangePassword: false,
});
const adminActor = await actorFor(adminDoc._id);

const factories = app.get(FactoriesService);
const people = app.get(PeopleService);
const pricing = app.get(PricingService);
const deliveries = app.get(DeliveriesService);

const mahakanda = await factories.create(adminActor, { name: 'Mahakanda Factory', code: 'MK', location: at(6.262, 80.545) });
const batuwangala = await factories.create(adminActor, { name: 'Batuwangala Factory', code: 'BT', location: at(6.245, 80.38) });

const staff = await people.registerStaff(adminActor, { ...identity('Nimali Perera'), factoryId: mahakanda.id });
await people.registerStaff(adminActor, { ...identity('Ruwan Silva'), factoryId: batuwangala.id });

const bank = (accountName: string) => ({ bankName: 'Sample Bank', branch: 'Morawaka', accountName, accountNumber: '0000001234' });
const sunil = await people.registerCollector(adminActor, {
  ...identity('Sunil Jayasinghe'),
  factoryId: mahakanda.id,
  vehicle: { number: 'LK-1001', capacityGrams: 1_500_000 },
  bank: bank('Sunil Jayasinghe'),
  route: [
    { name: 'Morawaka', location: at(6.249, 80.489) },
    { name: 'Alapaladeniya', location: at(6.262, 80.51) },
    { name: 'Kalubowitiyana', location: at(6.268, 80.53) },
    { name: 'Mahakanda Factory', location: at(6.262, 80.545) },
  ],
});
const kamal = await people.registerCollector(adminActor, {
  ...identity('Kamal Fernando'),
  factoryId: mahakanda.id,
  vehicle: { number: 'LK-1002', capacityGrams: 1_000_000 },
  bank: bank('Kamal Fernando'),
  route: [
    { name: 'Deniyaya', location: at(6.342, 80.559) },
    { name: 'Kotapola', location: at(6.291, 80.533) },
    { name: 'Mahakanda Factory', location: at(6.262, 80.545) },
  ],
});

const supplier = (name: string, lat: number, lng: number, collectorId: string) =>
  people.registerSupplier(adminActor, { ...identity(name), factoryId: mahakanda.id, location: at(lat, lng), collectorId });
const suppliers = [
  await supplier('Kusuma Wickrama', 6.251, 80.492, sunil.id),
  await supplier('Bandula Gamage', 6.259, 80.505, sunil.id),
  await supplier('Chandrani Liyanage', 6.265, 80.52, sunil.id),
  await supplier('Piyasena Dias', 6.27, 80.531, sunil.id),
  await supplier('Mala Ranasinghe', 6.31, 80.541, kamal.id),
  await supplier('Sarath Munasinghe', 6.335, 80.555, kamal.id),
];

// Everyone gets the same sample password, except Sarath, who shows the first sign-in.
const passwordHash = await hashPassword(SAMPLE_PASSWORD);
const newcomer = suppliers[5]!.id;
await users.updateMany(
  { _id: { $ne: newcomer } },
  { $set: { passwordHash, mustChangePassword: false, temporaryUntil: null } },
);

const today = colomboDay();
const price = await pricing.propose(await actorFor(staff.id), {
  factoryId: mahakanda.id,
  centsPerKg: 20_000,
  validFrom: `${today.slice(0, 8)}01`,
  season: 'Sample price',
});
await pricing.decide(adminActor, price.id, 'APPROVED');

const staffActor = await actorFor(staff.id);
const read = async (id: string, supplierId: string, kg: number, sacks: number) =>
  deliveries.addReading(await actorFor(id), crypto.randomUUID(), { supplierId, grossGrams: kg * 1000, sackCount: sacks });
const weigh = (supplierId: string, kg: number, sackCount: number) =>
  deliveries.weigh(staffActor, {
    supplierId, businessDate: today, grossGrams: kg * 1000, sackCount, water: { basisPoints: 500 }, unfit: { grams: 500 },
  });

const [kusuma, bandula, chandrani, piyasena] = suppliers.map((s) => s.id) as [string, string, string, string];
await read(kusuma, kusuma, 42, 2);
await read(sunil.id, kusuma, 42, 2);
const first = await weigh(kusuma, 42, 2);
await deliveries.confirm(staffActor, first.id, { revision: first.revision });
await read(bandula, bandula, 30.5, 1);
await read(sunil.id, bandula, 30, 1);
await weigh(bandula, 29.8, 1);
await read(chandrani, chandrani, 55, 3);
await read(sunil.id, chandrani, 54.6, 3);
await weigh(chandrani, 51, 3);
await read(sunil.id, piyasena, 24, 1);

// Mala is waiting for Kamal, who has not started yet.
await app.get(TripsService).request(await actorFor(suppliers[4]!.id), { sacksRequested: 2 });

const show = async (label: string, id: string) => {
  const user = (await users.findById(id).lean<User>())!;
  console.log(`${label.padEnd(12)} ${user.mobile.replace('+94', '0')}  ${user.memberNo ?? ''}`);
};
console.log(`\nSample data is ready. Password for everyone below: ${SAMPLE_PASSWORD}\n`);
await show('Admin', adminActor.id.toHexString());
await show('Staff', staff.id);
await show('Collector', sunil.id);
await show('Supplier', kusuma);
const sarath = (await users.findById(newcomer).lean<User>())!;
console.log(`First sign-in ${sarath.mobile.replace('+94', '0')}  password is the NIC: ${sarath.nic}`);
await app.close();
