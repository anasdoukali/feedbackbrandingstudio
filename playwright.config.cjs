const { defineConfig } = require('@playwright/test');
module.exports = defineConfig({
  testDir: './test',
  testMatch: '*.spec.cjs',
  workers: 1,
  use: { baseURL: 'http://127.0.0.1:3137', channel: 'chrome', headless: true },
  webServer: { command: 'node scripts/dev-server.mjs', env: { PORT: '3137' }, url: 'http://127.0.0.1:3137/manager/', reuseExistingServer: false },
  reporter: 'list'
});
