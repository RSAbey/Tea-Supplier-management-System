import { expect, request, test, type Browser } from '@playwright/test';
import { PASSWORD, shot } from './helpers.ts';

/**
 * The phone app, built for a browser (npm run export:web -w @tea/mobile).
 * This covers the screens and the work without signal. Location while the phone
 * is locked, secure storage and the real database need a phone.
 */
const APP = process.env['MOBILE_URL'] ?? 'http://localhost:8081';
const API = process.env['API_URL'] ?? 'http://localhost:3000';
const NEW_PASSWORD = 'phone-app-2027';

async function phone(browser: Browser) {
  const context = await browser.newContext({
    viewport: { width: 390, height: 800 },
    deviceScaleFactor: 2,
    geolocation: { latitude: 6.256, longitude: 80.494 },
    permissions: ['geolocation'],
  });
  await context.addInitScript(() => localStorage.getItem('language') ?? localStorage.setItem('language', 'en'));
  const signal = { on: true };
  await context.route('**/api/**', async (route) => {
    if (!signal.on) return route.abort();
    const { pathname, search } = new URL(route.request().url());
    await route.fulfill({ response: await route.fetch({ url: API + pathname + search }) });
  });
  const page = await context.newPage();
  await page.goto(APP);
  return { page, signal };
}

/** New people each time, so this test does not depend on the others. */
async function newRound() {
  const staff = await request.newContext({ baseURL: API });
  const post = async (path: string, data: object) => {
    const response = await staff.post(`/api/v1${path}`, { data });
    expect(response.ok(), await response.text()).toBe(true);
    return response.json();
  };
  const { user } = await post('/auth/sign-in', { identifier: '0700000002', password: PASSWORD, client: 'web' });
  const factoryId = user.factoryIds[0] as string;
  const digits = () => String(Math.floor(Math.random() * 100_000)).padStart(5, '0');
  const identity = (name: string) => ({ name, nic: `1980101${digits()}`, mobile: `07110${digits()}` });
  const place = { lat: 6.251, lng: 80.492 };
  const collector = identity('Nuwan Collector');
  const { id } = await post('/collectors', {
    ...collector,
    factoryId,
    vehicle: { number: `LK-${digits()}`, capacityGrams: 1_000_000 },
    bank: { bankName: 'Sample Bank', branch: 'Morawaka', accountName: collector.name, accountNumber: '0000001234' },
    route: [{ name: 'Start', location: place }, { name: 'End', location: { lat: 6.262, lng: 80.545 } }],
  });
  const supplier = identity('Sita Supplier');
  await post('/suppliers', { ...supplier, factoryId, location: place, collectorId: id });
  await staff.dispose();
  return { collector, supplier };
}

async function firstSignIn(browser: Browser, { nic, mobile }: { nic: string; mobile: string }) {
  const { page, signal } = await phone(browser);
  await page.getByLabel('Mobile number or member number').fill(mobile);
  await page.getByLabel('Password', { exact: true }).fill(nic);
  await page.getByRole('button', { name: 'Sign in' }).click();
  await page.getByLabel('NIC number or current password').fill(nic);
  await page.getByLabel('New password').fill(NEW_PASSWORD);
  await shot(page, 'phone-new-password');
  await page.getByRole('button', { name: 'Save password' }).click();
  await expect(page.getByRole('heading', { name: /Hello/ })).toBeVisible();
  return { page, signal };
}

test('a whole pickup on two phones, with the weight taken where there is no signal', async ({ browser }) => {
  test.setTimeout(60_000);
  const round = await newRound();
  const { page: supplier } = await firstSignIn(browser, round.supplier);
  await shot(supplier, 'phone-supplier-home');
  await supplier.getByRole('button', { name: 'Leaves ready today' }).click();
  await supplier.getByRole('button', { name: /\+1/ }).click();
  await supplier.getByRole('button', { name: /\+1/ }).click();
  await shot(supplier, 'phone-supplier-ask');
  await supplier.getByRole('button', { name: 'Tell the collector' }).click();
  await expect(supplier.getByText('Waiting for the trip to start')).toBeVisible();

  const { page: collector, signal } = await firstSignIn(browser, round.collector);
  const start = collector.getByRole('button', { name: 'Start the trip' });
  await expect(start).toBeDisabled();
  await collector.getByRole('radio', { name: 'Loaded', exact: true }).click();
  await shot(collector, 'phone-collector-load');
  const sent = collector.waitForResponse((r) => r.url().endsWith('/me/trip/positions') && r.status() === 204);
  await start.click();
  await sent;
  await expect(collector.getByText('Suppliers can see where you are')).toBeVisible();
  await shot(collector, 'phone-collector-stops');

  await supplier.reload();
  await expect(supplier.getByText('Nuwan Collector is on the way.')).toBeVisible();
  await expect(supplier.getByText('About 600 m from you')).toBeVisible();
  await expect(supplier.getByText('Nuwan Collector is near')).toBeVisible();
  await shot(supplier, 'phone-supplier-coming');

  signal.on = false;
  await collector.getByRole('button', { name: /Sita Supplier/ }).click();
  await expect(collector.getByText('Empty sacks to give: 2')).toBeVisible();
  await shot(collector, 'phone-collector-stop');
  await collector.getByRole('button', { name: 'Enter the weight' }).click();
  await collector.getByLabel('Full weight').fill('18,5');
  await shot(collector, 'phone-weight');
  await collector.getByRole('button', { name: 'Next' }).click();
  await expect(collector.getByText('18.5 kg')).toBeVisible();
  await shot(collector, 'phone-weight-check');
  await collector.getByRole('button', { name: 'Yes, save' }).click();
  await expect(collector.getByText('It will be sent when there is signal')).toBeVisible();
  await expect(collector.getByRole('button', { name: 'Finish at the factory' })).toBeDisabled();

  // The phone is switched off and on twice, still without signal.
  for (const _ of [1, 2]) {
    await collector.waitForTimeout(1500); // The app copies what it knows to the phone once a second.
    await collector.reload();
    await expect(collector.getByText('No signal.')).toBeVisible();
  }
  await expect(collector.getByText('Waiting to send: 1')).toBeVisible();
  await expect(collector.getByText('Stops left: 0')).toBeVisible();
  await shot(collector, 'phone-collector-offline');

  signal.on = true;
  await collector.getByRole('button', { name: 'Send now' }).click();
  await expect(collector.getByText('Collected', { exact: true })).toBeVisible();
  await collector.getByRole('button', { name: 'Finish at the factory' }).click();
  await expect(start).toBeVisible();

  await supplier.reload();
  await expect(supplier.getByText('Your leaves were collected.')).toBeVisible();
  await supplier.getByRole('radio', { name: 'සිංහල' }).click();
  await supplier.getByText('ඔබේ දළු එකතු කළා.').scrollIntoViewIfNeeded();
  await shot(supplier, 'phone-supplier-si');

  // Nothing of this person stays on the phone.
  await collector.getByRole('button', { name: 'Sign out' }).click();
  await expect(collector.getByRole('button', { name: 'Sign in' })).toBeVisible();
  await expect.poll(() => collector.evaluate(() => JSON.stringify(localStorage))).not.toContain('Sita');
});

test('a weight that the factory refuses stays on the phone until the collector has seen it', async ({ browser }) => {
  test.setTimeout(40_000);
  const round = await newRound();
  const { page, signal } = await firstSignIn(browser, round.collector);
  signal.on = false;
  const record = async (kg: string) => {
    await page.getByRole('button', { name: /Sita Supplier/ }).click();
    await page.getByLabel('Full weight').fill(kg);
    await page.getByRole('button', { name: 'Next' }).click();
    await page.getByRole('button', { name: 'Yes, save' }).click();
  };
  await record('12');
  await expect(page.getByText('Recorded: 12.0 kg')).toBeVisible();

  const staff = await request.newContext({ baseURL: `${API}/api/v1/` });
  await staff.post('auth/sign-in', { data: { identifier: '0700000002', password: PASSWORD, client: 'web' } });
  const supplier = (await (await staff.get('suppliers?q=sita&limit=100')).json()).items.find((s: { mobile: string }) => s.mobile.endsWith(round.supplier.mobile.slice(1)));
  const day = new Date(Date.now() + 5.5 * 3_600_000).toISOString().slice(0, 10);
  const weighed = await (await staff.post('deliveries/weigh', { data: { supplierId: supplier.id, businessDate: day, grossGrams: 12_000, sackCount: 1, water: { grams: 0 }, unfit: { grams: 0 } } })).json();
  expect((await staff.post(`deliveries/${weighed.id}/confirm`, { data: { revision: weighed.revision } })).ok()).toBe(true);
  await staff.dispose();

  signal.on = true;
  await page.getByRole('button', { name: 'Send now' }).click();
  await expect(page.getByText('did not accept this')).toBeVisible();
  await expect(page.getByText('Sita Supplier: 12.0 kg')).toBeVisible();
  await shot(page, 'phone-refused');
  await page.getByRole('button', { name: 'Remove from the phone' }).click();
  await expect(page.getByText('did not accept this')).toBeHidden();
});
