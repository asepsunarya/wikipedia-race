import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { defineConfig, devices } from '@playwright/test';
import { E2E_DATABASE_ENV } from './e2e/helpers/database';

const PORT = 4173;
const BASE_PATH = '/play/sprint-wiki/';
const executablePath = process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE;
// One database file per run, in a directory of its own. The workers inherit the path, so a
// test can put a user, a session or a theme where the server reads them.
const databasePath = (process.env[E2E_DATABASE_ENV] ??= join(
  mkdtempSync(join(tmpdir(), 'wiki-sprint-e2e-')),
  'wiki-sprint.db',
));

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
      // History and themes are written like in production, to a database made for this run.
      DATABASE_PATH: databasePath,
      // The suite runs as a deployment without the Google client: no sign-in anywhere.
      GOOGLE_CLIENT_ID: '',
      GOOGLE_CLIENT_SECRET: '',
      PUBLIC_URL: '',
      ADMIN_EMAILS: '',
    },
  },
});
