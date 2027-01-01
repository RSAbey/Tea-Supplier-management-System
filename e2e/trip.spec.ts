import { expect, test } from '@playwright/test';
import { person, shot } from './helpers.ts';

test('a supplier asks for a pickup, and follows the collector until the leaf is taken', async ({ browser }) => {
  const supplier = await person(browser, '0700000006', undefined, true); // Kusuma, at 6.251, 80.492
  await shot(supplier, 'pickup-home');
  await supplier.getByRole('button', { name: 'Leaves ready today' }).click();
  await supplier.getByRole('button', { name: '+1' }).click();
  await supplier.getByRole('button', { name: '+1' }).click();
  await shot(supplier, 'pickup-ask');
  await supplier.getByRole('button', { name: 'Tell the collector' }).click();
  await expect(supplier.getByText('Waiting for the trip to start')).toBeVisible();

  const collector = await person(browser, '0700000004', undefined, true); // Sunil
  await collector.context().setGeolocation({ latitude: 6.256, longitude: 80.494 });
  await collector.context().grantPermissions(['geolocation']);
  await expect(collector.getByText('Suppliers with leaves today: 1')).toBeVisible();
  await expect(collector.getByRole('button', { name: 'Start the trip' })).toBeDisabled();
  await collector.getByRole('radio', { name: 'Loaded', exact: true }).check();
  await shot(collector, 'collector-load');
  const sent = collector.waitForResponse((r) => r.url().endsWith('/me/trip/positions') && r.status() === 204);
  await collector.getByRole('button', { name: 'Start the trip' }).click();
  await sent;
  await shot(collector, 'collector-stops');

  await supplier.reload();
  await expect(supplier.getByText('Sunil Jayasinghe is on the way.')).toBeVisible();
  await expect(supplier.getByText('Sunil Jayasinghe is near')).toBeVisible();
  await expect(supplier.locator('path.leaflet-interactive')).toHaveCount(2);
  await shot(supplier, 'pickup-coming');
  await supplier.getByRole('button', { name: 'OK, I have read these' }).click();
  await expect(supplier.getByText('Sunil Jayasinghe is near')).toBeHidden();

  await collector.getByRole('button', { name: 'Report a problem' }).click();
  await collector.getByRole('radio', { name: 'Vehicle broke down' }).check();
  await collector.getByLabel('Tell more').fill('Flat tyre');
  await collector.getByRole('button', { name: 'Send' }).click();
  await expect(collector.getByRole('status')).toContainText('have been told');

  const staff = await person(browser, '0700000002');
  await staff.getByRole('link', { name: 'On the road' }).click();
  await expect(staff.getByText('Vehicle broke down. Flat tyre')).toBeVisible();
  await expect(staff.getByRole('row', { name: /Kusuma/ })).toContainText('Collector is coming');
  await expect(staff.getByRole('row', { name: /Mala/ })).toContainText('Waiting for the trip');
  await staff.getByRole('button', { name: /Messages/ }).click();
  await expect(staff.getByText('Sunil Jayasinghe: the vehicle broke down.')).toBeVisible();
  await shot(staff, 'staff-road');

  await collector.getByRole('button', { name: /Kusuma/ }).click();
  await shot(collector, 'collector-stop');
  await collector.getByRole('button', { name: 'Enter the weight' }).click();
  await collector.getByLabel('Full weight').fill('18');
  await expect(collector.getByLabel('Empty sacks given')).toHaveValue('2');
  await collector.getByRole('button', { name: 'Next' }).click();
  await collector.getByRole('button', { name: 'Yes, save' }).click();
  await collector.getByRole('button', { name: 'Finish at the factory' }).click();
  await expect(collector.getByRole('button', { name: 'Start the trip' })).toBeEnabled();

  await supplier.reload();
  await expect(supplier.getByText('Your leaves were collected.')).toBeVisible();
  await expect(supplier.locator('.leaflet-container')).toHaveCount(0);
});

test('staff can give a waiting supplier to another collector', async ({ browser }) => {
  const staff = await person(browser, '0700000002');
  await staff.getByRole('link', { name: 'On the road' }).click();
  await staff.getByRole('row', { name: /Mala/ }).getByRole('button', { name: 'Change collector' }).click();
  await staff.getByRole('combobox', { name: 'Collector' }).selectOption({ label: 'Sunil Jayasinghe, LK-1001' });
  await staff.locator('dialog').getByRole('button', { name: 'Change collector' }).click();
  await expect(staff.getByRole('row', { name: /Mala/ })).toContainText('Sunil Jayasinghe');
});
