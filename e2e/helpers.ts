import type { Browser, Page } from '@playwright/test';

export const PASSWORD = 'tea-sample-2027';
const shots = process.env['SHOTS'];
export const shot = async (page: Page, name: string) => {
  if (shots) await page.screenshot({ path: `${shots}/${name}.png`, fullPage: true });
};

/** Each person gets a separate browser, as they would in real life. */
export async function person(browser: Browser, mobile: string, password = PASSWORD, phone = false): Promise<Page> {
  const context = await browser.newContext({ viewport: phone ? { width: 390, height: 800 } : { width: 1280, height: 850 } });
  await context.addInitScript(() => localStorage.getItem('language') ?? localStorage.setItem('language', 'en'));
  const page = await context.newPage();
  await page.goto('/');
  await page.getByLabel('Mobile number or member number').fill(mobile);
  await page.getByLabel('Password').fill(password);
  await page.getByRole('button', { name: 'Sign in' }).click();
  return page;
}
