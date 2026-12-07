import { defineConfig, devices } from '@playwright/test';

const PORT = 4173;
const BASE_PATH = '/play/sprint-wiki/';
const executablePath = process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE;

export default defineConfig({
  testDir: 'e2e',
  testMatch: '**/*.spec.ts',
  forbidOnly: !!process.env.CI,
  reporter: 'list',
  use: {
    baseURL: `http://127.0.0.1:${PORT}${BASE_PATH}`,
    launchOptions: executablePath ? { executablePath } : {},
  },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
  webServer: {
    command: 'npm run build && npm start',
    url: `http://127.0.0.1:${PORT}${BASE_PATH}health`,
    reuseExistingServer: false,
    timeout: 180_000,
    env: {
      PORT: String(PORT),
      BASE_PATH,
      POOLS_FILE: 'e2e/fixtures/pools.e2e.json',
      THEMES_FILE: 'e2e/fixtures/themes.e2e.json',
    },
  },
});
