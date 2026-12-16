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
    // Use the computer's real graphics card, as a phone would use its own.
    // Without this flag Chromium draws in software on the CPU, which the CPU slowdown test then slows too.
    { name: 'chromium', use: { ...devices['Pixel 7'], launchOptions: { args: ['--enable-gpu', '--use-angle=d3d11', '--ignore-gpu-blocklist'] } } },
    { name: 'webkit', use: { ...devices['iPhone 14'] } },
  ],
});
