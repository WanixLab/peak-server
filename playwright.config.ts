import { defineConfig } from '@playwright/test';

// E2E tests cover the whole system (backend API + auth flow). Point BASE_URL
// at a running stack (e.g. the dev compose) or let CI start one first.
export default defineConfig({
  testDir: './e2e',
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 2 : 0,
  reporter: 'html',
  use: {
    baseURL: process.env.BASE_URL ?? 'http://localhost:5000',
    trace: 'on-first-retry',
  },
});
