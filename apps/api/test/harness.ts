import { getConnectionToken } from '@nestjs/mongoose';
import type { NestExpressApplication } from '@nestjs/platform-express';
import type { Connection } from 'mongoose';
import request from 'supertest';
import { hashPassword } from '../src/auth/passwords.ts';
import { createApp } from '../src/create-app.ts';
import { setupDatabase } from '../src/database/setup.ts';

export const PASSWORD = 'a-test-password';
const URI = process.env['MONGODB_TEST_URI'] ?? 'mongodb://localhost:27017/?replicaSet=rs0';

/** A real API on a real, separate database that is dropped afterwards. */
export async function startApi() {
  const app: NestExpressApplication = await createApp({
    NODE_ENV: 'test',
    MONGODB_URI: URI,
    MONGODB_DB: `tea_test_${crypto.randomUUID().slice(0, 8)}`,
    PORT: 0,
  });
  await app.init();
  const connection = app.get<Connection>(getConnectionToken());
  await setupDatabase(connection);
  const server = app.getHttpServer();
  const users = connection.models['User']!;
  let sequence = 0;

  const identity = (name: string) => {
    sequence++;
    const n = String(sequence).padStart(4, '0');
    return { name, nic: `1980${100 + sequence}${n}0`, mobile: `+9471000${n}` };
  };

  const as = (token?: string) => {
    const send = (method: 'get' | 'post' | 'put' | 'patch') => (path: string, body?: object, headers: object = {}) => {
      const call = request(server)[method](`/api/v1${path}`).set(headers as Record<string, string>);
      if (token) call.set('Authorization', `Bearer ${token}`);
      return body ? call.send(body) : call;
    };
    return { get: send('get'), post: send('post'), put: send('put'), patch: send('patch') };
  };
  type Client = ReturnType<typeof as>;

  const signIn = async (identifier: string, password = PASSWORD): Promise<Client> => {
    const response = await as().post('/auth/sign-in', { identifier, password, client: 'mobile' }).expect(200);
    return as(response.body.token);
  };
  /** Skips the first-password step, which has its own test. */
  const activate = async (id: string) => {
    await users.updateOne({ _id: id }, { $set: { passwordHash: await hashPassword(PASSWORD), mustChangePassword: false, temporaryUntil: null } });
    return signIn((await users.findById(id).lean<{ mobile: string }>())!.mobile);
  };

  const adminIdentity = identity('Test Admin');
  await users.create({
    ...adminIdentity, role: 'ADMIN', nameKey: 'test admin', factoryIds: [],
    passwordHash: await hashPassword(PASSWORD), mustChangePassword: false,
  });
  const admin = await signIn(adminIdentity.mobile);

  const location = { lat: 6.25, lng: 80.5 };
  const factory = async (code: string) =>
    (await admin.post('/factories', { name: `Factory ${code}`, code, location }).expect(201)).body.id as string;
  const collectorBody = (factoryId: string, over: object = {}) => ({
    ...identity('Test Collector'),
    factoryId,
    vehicle: { number: `V-${sequence}00`, capacityGrams: 1_000_000 },
    bank: { bankName: 'Bank', branch: 'Branch', accountName: 'Test Collector', accountNumber: '123456789' },
    route: [{ name: 'A', location: { lat: 6.25, lng: 80.5 } }, { name: 'B', location: { lat: 6.25, lng: 80.6 } }],
    ...over,
  });
  const supplierBody = (factoryId: string, collectorId: string | null) => ({
    ...identity('Test Supplier'), factoryId, location, collectorId,
  });
  const register = async (path: string, body: object) =>
    (await admin.post(path, body).expect(201)).body as { id: string; memberNo: string };

  /** A factory with one signed-in person of each kind. */
  const team = async (code: string) => {
    const factoryId = await factory(code);
    const staffId = (await register('/staff', { ...identity('Test Staff'), factoryId })).id;
    const collectorId = (await register('/collectors', collectorBody(factoryId))).id;
    const supplierId = (await register('/suppliers', supplierBody(factoryId, collectorId))).id;
    return {
      factoryId, staffId, collectorId, supplierId,
      staff: await activate(staffId),
      collector: await activate(collectorId),
      supplier: await activate(supplierId),
    };
  };

  return {
    connection, users, as, admin, identity, signIn, activate, register, collectorBody, supplierBody, team,
    stop: async () => {
      await connection.dropDatabase();
      await app.close();
    },
  };
}
export type Api = Awaited<ReturnType<typeof startApi>>;
export type Team = Awaited<ReturnType<Api['team']>>;
