import { expect, test, type Browser, type Page } from '@playwright/test';

const PASSWORD = 'tea-sample-2027';
const shots = process.env['SHOTS'];
const shot = async (page: Page, name: string) => {
  if (shots) await page.screenshot({ path: `${shots}/${name}.png`, fullPage: true });
};

/** Each person gets a separate browser, as they would in real life. */
async function person(browser: Browser, mobile: string, password = PASSWORD, phone = false): Promise<Page> {
  const context = await browser.newContext({ viewport: phone ? { width: 390, height: 800 } : { width: 1280, height: 850 } });
  await context.addInitScript(() => localStorage.getItem('language') ?? localStorage.setItem('language', 'en'));
  const page = await context.newPage();
  await page.goto('/');
  await page.getByLabel('Mobile number or member number').fill(mobile);
  await page.getByLabel('Password').fill(password);
  await page.getByRole('button', { name: 'Sign in' }).click();
  return page;
}

test('leaf goes from the supplier to the factory, and the supplier sees the money', async ({ browser }) => {
  const supplier = await person(browser, '0700000009', PASSWORD, true); // Piyasena: the collector already entered 24 kg
  await shot(supplier, 'supplier-home');
  await supplier.getByRole('button', { name: 'Enter the weight of my leaves' }).click();
  await supplier.getByLabel('Full weight').fill('24.4');
  await supplier.getByRole('button', { name: 'Next' }).click();
  await expect(supplier.getByText('24.4 kg')).toBeVisible();
  await shot(supplier, 'supplier-check');
  await supplier.getByRole('button', { name: 'Yes, save' }).click();
  await expect(supplier.getByRole('status')).toContainText('Saved');

  const staff = await person(browser, 'mk-e0001');
  await expect(staff.getByRole('heading', { name: 'Today' })).toBeVisible();
  await expect(staff.getByRole('cell', { name: /Piyasena/ })).toBeVisible();
  await shot(staff, 'staff-today');
  await staff.getByRole('link', { name: 'Weighing' }).click();
  await staff.getByLabel('Find a supplier').fill('piya');
  await expect(staff.getByRole('button', { name: /Piyasena/ })).toBeVisible();
  await staff.getByLabel('Find a supplier').press('Enter');
  await staff.getByLabel('Full weight').fill('23.6');
  await staff.getByLabel('Water', { exact: true }).fill('0');
  await staff.getByLabel('Full weight').press('Enter');
  await expect(staff.getByText('The average is proposed')).toBeVisible();
  await shot(staff, 'staff-compare');
  await staff.getByRole('button', { name: 'OK, use 24.0 kg' }).click();
  // 24 kg less one 1.5 kg sack, at Rs 200 a kilo.
  await expect(staff.getByText('Rs 4,500.00')).toBeVisible();

  await supplier.reload();
  await expect(supplier.getByText('Rs 4,500.00').first()).toBeVisible();
  await expect(supplier.getByText('Done')).toBeVisible();
  await shot(supplier, 'supplier-result');
});

test('staff must choose and explain when weights differ too much', async ({ browser }) => {
  const staff = await person(browser, '0700000002');
  await staff.getByRole('row', { name: /Chandrani/ }).getByRole('link').click();
  await expect(staff.getByRole('alert')).toContainText('Difference 4.0 kg, limit 1.0 kg');
  await expect(staff.getByRole('button', { name: 'Choose a weight' })).toBeDisabled();
  await shot(staff, 'staff-mismatch');
  await staff.getByRole('radio', { name: /Factory/ }).check();
  await staff.getByLabel('Why this weight?').fill('One sack was left on the lorry');
  await staff.getByRole('button', { name: 'OK, use 51.0 kg' }).click();
  await expect(staff.getByText(/Confirmed\. Chandrani/)).toBeVisible();
});

test('a new supplier must replace the NIC password, in Sinhala', async ({ browser }) => {
  const page = await person(browser, '0700000011', '198011100110', true);
  await expect(page.getByRole('heading', { name: 'Choose a new password' })).toBeVisible();
  await page.getByRole('button', { name: 'සිංහල' }).click();
  await expect(page.getByRole('heading', { name: 'අලුත් මුරපදයක් දෙන්න' })).toBeVisible();
  await shot(page, 'new-password-si');
  await page.locator('input').nth(0).fill('198011100110');
  await page.locator('input').nth(1).fill('morawaka-tea-9');
  await page.locator('button[type=submit]').click();
  await expect(page.getByText('අද කිලෝ 1ක මිල')).toBeVisible();
  await shot(page, 'supplier-home-si');
});

test('staff register a collector and a supplier near the route', async ({ browser }) => {
  const staff = await person(browser, '0700000002');
  await staff.getByRole('link', { name: 'Collectors and routes' }).click();
  await staff.getByRole('button', { name: 'Register collector' }).click();
  const fill = async (fields: Record<string, string>) => {
    for (const [label, value] of Object.entries(fields)) await staff.getByLabel(label, { exact: true }).fill(value);
  };
  await fill({
    'Full name': 'Test Collector', 'NIC number': '197512304567', 'Mobile number': '0700000101',
    'Vehicle number': 'LK-9001', 'Vehicle can carry (kg)': '800', Bank: 'Sample Bank', Branch: 'Deniyaya',
    'Account name': 'Test Collector', 'Account number': '000999888',
  });
  await staff.locator('.leaflet-container').click({ position: { x: 120, y: 60 } });
  await staff.getByLabel('Name of stop 1').fill('Junction');
  await staff.getByRole('button', { name: 'Add the factory as the last stop' }).click();
  await shot(staff, 'register-collector');
  await staff.locator('dialog').getByRole('button', { name: 'Register collector' }).click();
  await expect(staff.getByRole('status')).toContainText('MK-C0003');

  await staff.getByRole('link', { name: 'Suppliers' }).click();
  await staff.getByRole('button', { name: 'Register supplier' }).click();
  await fill({ 'Full name': 'Test Supplier', 'NIC number': '853400937V', 'Mobile number': '0700000102' });
  await staff.locator('.leaflet-container').click({ position: { x: 125, y: 65 } });
  // The pin must land where the person clicked, in the middle of a correctly sized map.
  await expect(staff.locator('.leaflet-container path.leaflet-interactive')).toBeInViewport();
  await staff.getByRole('radio', { name: /Test Collector, LK-9001/ }).check();
  await shot(staff, 'register-supplier');
  await staff.locator('dialog').getByRole('button', { name: 'Register supplier' }).click();
  await expect(staff.getByRole('status')).toContainText('MK-S0007');
});

test('only an admin can approve a price', async ({ browser }) => {
  const staff = await person(browser, '0700000002');
  await staff.getByRole('link', { name: 'Prices' }).click();
  await staff.getByLabel('Price for 1 kg').fill('215.50');
  const later = new Date(Date.now() + 40 * 86_400_000).toISOString().slice(0, 10);
  await staff.getByLabel('Starts on').fill(later);
  await staff.getByRole('button', { name: 'Propose price' }).click();
  const row = (page: Page) => page.getByRole('row', { name: /215\.50/ });
  await expect(row(staff)).toContainText('Waiting for an admin');
  await expect(row(staff).getByRole('button')).toHaveCount(0);

  const admin = await person(browser, '0700000001');
  await admin.getByLabel('Factory').selectOption({ label: 'Mahakanda Factory' });
  await admin.getByRole('link', { name: 'Prices' }).click();
  await row(admin).getByRole('button', { name: 'Approve' }).click();
  await expect(row(admin)).toContainText('Approved');
  await shot(admin, 'admin-prices');
});
