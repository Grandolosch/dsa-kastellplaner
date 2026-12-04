import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: 'tests/e2e',
  timeout: 30_000,
  use: { baseURL: 'http://localhost:4174', trace: 'off' },
  webServer: {
    command: 'node scripts/serve.mjs --port 4174 --no-open',
    port: 4174,
    reuseExistingServer: false,
  },
});
