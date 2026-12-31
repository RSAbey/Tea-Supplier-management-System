import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { PASSWORD, startApi, type Api, type Team } from './harness.ts';

let api: Api;
let a: Team;
let b: Team;
beforeAll(async () => {
  api = await startApi();
  a = await api.team('AA');
  b = await api.team('BB');
});
afterAll(() => api.stop());

describe('first sign-in', () => {
  it('accepts the NIC once, then insists on a new password', async () => {
    const person = { ...api.supplierBody(a.factoryId, null), nic: '853400937V' };
    const { memberNo } = await api.register('/suppliers', person);
    const client = await api.signIn(memberNo.toLowerCase(), '853400937v');

    expect((await client.get('/me/account').expect(403)).body.code).toBe('PASSWORD_CHANGE_REQUIRED');
    const change = (newPassword: string) => client.post('/auth/password', { currentPassword: '198534000937', newPassword });
    expect((await change('853400937V')).body.code).toBe('PASSWORD_IS_NIC');
    expect((await change('short')).body.fields).toHaveProperty('newPassword');
    await change('kurunduwatta tea').expect(200);
    await client.get('/me/account').expect(200);
    await api.signIn(person.mobile, 'kurunduwatta tea');
    await api.as().post('/auth/sign-in', { identifier: person.mobile, password: '853400937V', client: 'web' }).expect(401);
  });

  it('refuses a temporary password after it expires', async () => {
    const person = api.supplierBody(a.factoryId, null);
    const { id } = await api.register('/suppliers', person);
    await api.users.updateOne({ _id: id }, { $set: { temporaryUntil: new Date(0) } });
    const response = await api.as().post('/auth/sign-in', { identifier: person.mobile, password: person.nic, client: 'web' });
    expect(response.body.code).toBe('TEMPORARY_PASSWORD_EXPIRED');
  });

  it('treats the old and new form of one NIC as the same person', async () => {
    const response = await api.admin.post('/suppliers', { ...api.supplierBody(a.factoryId, null), nic: '198534000937' });
    expect(response.status).toBe(409);
    expect(response.body.fields).toEqual({ nic: 'Already in use' });
  });
});

describe('sign-in protection', () => {
  it('locks an account after 5 wrong passwords, even for the right one', async () => {
    const person = api.supplierBody(a.factoryId, null);
    const { memberNo } = await api.register('/suppliers', person);
    const attempt = (password: string, identifier = person.mobile) =>
      api.as().post('/auth/sign-in', { identifier, password, client: 'web' });
    // Both sign-in names count towards one limit.
    for (let i = 0; i < 5; i++) await attempt('wrong', i % 2 ? memberNo : person.mobile).expect(401);
    expect((await attempt(person.nic).expect(429)).body.code).toBe('TOO_MANY_ATTEMPTS');
  });

  it('gives the website a cookie that scripts cannot read, and no token', async () => {
    const { mobile } = (await api.users.findById(a.staffId).lean<{ mobile: string }>())!;
    const response = await api.as().post('/auth/sign-in', { identifier: mobile, password: PASSWORD, client: 'web' }).expect(200);
    expect(response.body.token).toBeUndefined();
    const cookie = response.headers['set-cookie']![0]!;
    expect(cookie).toMatch(/HttpOnly/);
    expect(cookie).toMatch(/SameSite=Strict/);
    await api.as().get('/auth/me', undefined, { Cookie: cookie.split(';')[0] }).expect(200);
  });

  it('signs a person out everywhere when staff reset the password', async () => {
    const person = api.supplierBody(a.factoryId, null);
    const { id } = await api.register('/suppliers', person);
    const client = await api.activate(id);
    await a.staff.post(`/users/${id}/reset-password`).expect(204);
    await client.get('/auth/me').expect(401);
    await api.signIn(person.mobile, person.nic);
  });

  it('stops a deactivated person at once', async () => {
    const { id } = await api.register('/suppliers', api.supplierBody(a.factoryId, null));
    const client = await api.activate(id);
    await a.staff.patch(`/users/${id}/active`, { active: false }).expect(200);
    await client.get('/auth/me').expect(401);
  });
});

describe('permissions', () => {
  const ID = '0'.repeat(24);
  /** Who may call each route. Anyone else must get 403, whatever they send. */
  const routes: [method: 'get' | 'post' | 'put' | 'patch', path: string, allowed: string][] = [
    ['get', '/factories', 'admin staff collector supplier'],
    ['post', '/factories', 'admin'],
    ['put', `/factories/${ID}/settings`, 'admin'],
    ['get', '/staff', 'admin'],
    ['post', '/staff', 'admin'],
    ['get', '/suppliers', 'admin staff'],
    ['post', '/suppliers', 'admin staff'],
    ['patch', `/suppliers/${ID}`, 'admin staff'],
    ['get', '/collectors', 'admin staff'],
    ['post', '/collectors', 'admin staff'],
    ['get', '/collectors/suggestions', 'admin staff'],
    ['get', '/me/round', 'collector'],
    ['get', '/me/account', 'supplier'],
    ['post', `/users/${ID}/reset-password`, 'admin staff'],
    ['patch', `/users/${ID}/active`, 'admin staff'],
    ['get', '/prices', 'admin staff'],
    ['get', '/prices/today', 'collector supplier'],
    ['post', '/prices', 'admin staff'],
    ['post', `/prices/${ID}/approve`, 'admin'],
    ['post', `/prices/${ID}/reject`, 'admin'],
    ['get', '/deliveries', 'admin staff collector supplier'],
    ['get', '/deliveries/summary', 'admin staff'],
    ['post', '/deliveries/readings', 'collector supplier'],
    ['post', '/deliveries/weigh', 'admin staff'],
    ['post', `/deliveries/${ID}/confirm`, 'admin staff'],
    ['post', `/deliveries/${ID}/correct`, 'admin staff'],
    ['get', '/me/pickup', 'supplier'],
    ['post', '/me/pickup', 'supplier'],
    ['post', '/me/pickup/cancel', 'supplier'],
    ['get', '/me/trip', 'collector'],
    ['post', '/me/trip/start', 'collector'],
    ['post', `/me/trip/stops/${ID}/missed`, 'collector'],
    ['post', '/me/trip/positions', 'collector'],
    ['post', '/me/trip/finish', 'collector'],
    ['post', '/me/problems', 'collector'],
    ['get', '/trips/today', 'admin staff'],
    ['post', `/pickups/${ID}/assign`, 'admin staff'],
    ['get', '/me/notices', 'admin staff collector supplier'],
    ['post', '/me/notices/read', 'admin staff collector supplier'],
  ];
  it.each(routes)('%s %s is for %s', async (method, path, allowed) => {
    const clients = { admin: api.admin, staff: a.staff, collector: a.collector, supplier: a.supplier };
    for (const [role, client] of Object.entries(clients)) {
      const { status, body } = await client[method](path);
      if (allowed.split(' ').includes(role)) expect([role, body.code]).not.toEqual([role, 'NOT_ALLOWED']);
      else expect([role, status, body.code]).toEqual([role, 403, 'NOT_ALLOWED']);
    }
    await api.as()[method](path).expect(401);
  });
});

describe('separate factories', () => {
  it('keeps staff out of another factory', async () => {
    const wrong = async (call: PromiseLike<{ body: { code: string } }>) =>
      expect((await call).body.code).toBe('WRONG_FACTORY');
    await wrong(a.staff.get(`/suppliers?factoryId=${b.factoryId}`));
    await wrong(a.staff.post('/suppliers', api.supplierBody(b.factoryId, null)));
    await wrong(a.staff.patch(`/suppliers/${b.supplierId}`, { collectorId: null }));
    await wrong(a.staff.post(`/users/${b.supplierId}/reset-password`));
    await wrong(a.staff.post('/prices', { factoryId: b.factoryId, centsPerKg: 20_000, validFrom: '2027-01-01' }));
    expect((await a.staff.post(`/users/${b.staffId}/reset-password`)).body.code).toBe('NOT_ALLOWED');
    const own = (await a.staff.get('/suppliers')).body.items as { factoryIds: string[] }[];
    expect(own.every((s) => s.factoryIds[0] === a.factoryId)).toBe(true);
  });

  it('refuses a collector from another factory', async () => {
    await api.admin.post('/suppliers', api.supplierBody(a.factoryId, b.collectorId)).expect(404);
  });

  it('masks NIC and bank numbers', async () => {
    const [collector] = (await a.staff.get('/collectors')).body.items;
    expect(collector.nic).toMatch(/^•{8}\d{4}$/);
    expect(collector.bank.accountNumber).toBe('•••••6789');
    expect(JSON.stringify(collector)).not.toContain('passwordHash');
  });
});

describe('collector suggestions', () => {
  it('leaves out collectors who are too far or already full, nearest first', async () => {
    const team = await api.team('CC');
    const route = (lat: number) => [{ name: 'A', location: { lat, lng: 80.5 } }, { name: 'B', location: { lat, lng: 80.6 } }];
    const near = await api.register('/collectors', api.collectorBody(team.factoryId, { route: route(6.26) }));
    await api.register('/collectors', api.collectorBody(team.factoryId, { route: route(6.4) }));
    const query = `/collectors/suggestions?factoryId=${team.factoryId}&lat=6.25&lng=80.55`;
    const ids = async () => ((await team.staff.get(query).expect(200)).body as { id: string }[]).map((s) => s.id);
    expect(await ids()).toEqual([team.collectorId, near.id]);

    await api.connection.models['Collector']!.updateOne({ _id: team.collectorId }, { $set: { 'vehicle.capacityGrams': 20_000 } });
    await team.collector.post('/deliveries/readings', { supplierId: team.supplierId, grossGrams: 20_000, sackCount: 1 }, { 'Idempotency-Key': crypto.randomUUID() }).expect(201);
    const { colomboDay } = await import('@tea/shared');
    const weighed = await team.staff.post('/deliveries/weigh', { supplierId: team.supplierId, businessDate: colomboDay(), grossGrams: 20_000, sackCount: 1, water: { grams: 0 }, unfit: { grams: 0 } }).expect(200);
    await team.staff.post(`/deliveries/${weighed.body.id}/confirm`, { revision: weighed.body.revision }).expect(200);
    expect(await ids()).toEqual([near.id]);
  });
});
