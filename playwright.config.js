import { defineConfig } from '@playwright/test';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const fixtureRoot = path.join(__dirname, 'tests', 'fixtures', 'codex-root');

export default defineConfig({
  testDir: './tests/e2e',
  timeout: 30_000,
  use: {
    baseURL: 'http://127.0.0.1:4173'
  },
  expect: {
    timeout: 10_000
  },
  webServer: {
    command: 'sh -c "node tests/fixtures/setup-codex-fixture.js && npm run build && npm start"',
    url: 'http://127.0.0.1:4173',
    reuseExistingServer: false,
    timeout: 120_000,
    env: {
      PORT: '4173',
      CODEX_USAGE_ROOT: fixtureRoot,
      VITE_CODEX_USAGE_ROOT: fixtureRoot
    }
  }
});
