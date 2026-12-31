import { defineConfig } from '@playwright/test';

/** Expects the API and the website to be running with fresh sample data. See docs/setup.md. */
export default defineConfig({
  testDir: 'e2e',
  workers: 1,
  timeout: 20_000,
  use: { actionTimeout: 5_000, baseURL: process.env['WEB_URL'] ?? 'http://localhost:5173', trace: 'retain-on-failure' },
});
