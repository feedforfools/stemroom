import path from 'node:path';
import { defineConfig, devices } from '@playwright/test';
import { BASE_URL, DB_URL, PORT } from './constants.ts';

const root = path.resolve(import.meta.dirname, '..');
const viewport = { width: 1280, height: 800 };

export default defineConfig({
  testDir: import.meta.dirname,
  workers: 1,
  fullyParallel: false,
  retries: 0,
  timeout: 120_000,
  expect: { timeout: 10_000 },
  reporter: [['list'], ['html', { open: 'never' }]],
  globalSetup: './global-setup.ts',
  use: { baseURL: BASE_URL, trace: 'retain-on-failure' },
  webServer: {
    // Production build into its own dist dir, so a running `next dev` on :3000 is not disturbed.
    command: `pnpm --filter @stemroom/web build && pnpm --filter @stemroom/web exec next start -p ${PORT}`,
    cwd: root,
    url: `${BASE_URL}/enter`,
    reuseExistingServer: false,
    timeout: 300_000,
    env: { DATABASE_URL: DB_URL, NEXT_PUBLIC_E2E: '1', NEXT_DIST_DIR: '.next-e2e' },
  },
  projects: [
    {
      name: 'chromium',
      use: { ...devices['Desktop Chrome'], viewport, launchOptions: { args: ['--autoplay-policy=no-user-gesture-required'] } },
    },
    { name: 'webkit', use: { ...devices['Desktop Safari'], viewport } },
    { name: 'mobile', use: { ...devices['iPhone 13'] } },
  ],
});
