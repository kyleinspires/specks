import { defineConfig, devices } from '@playwright/test';

const BASE_URL = process.env.BASE_URL || 'http://localhost:8080/';
const local = BASE_URL.includes('localhost');

export default defineConfig({
  testDir: 'tests/e2e',
  timeout: 180_000,
  fullyParallel: false,
  workers: 1,
  reporter: [['list']],
  use: { baseURL: BASE_URL },
  webServer: local ? {
    command: 'node tools/build.mjs && node tools/serve.mjs 8080',
    url: 'http://localhost:8080/',
    reuseExistingServer: true,
  } : undefined,
  projects: [
    { name: 'chromium', use: { ...devices['Pixel 7'] } },
    { name: 'webkit', use: { ...devices['iPhone 14'] } },
  ],
});
