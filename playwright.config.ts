import { defineConfig } from '@playwright/test';
// Software rendering: these check behaviour, not frame rate.
export default defineConfig({
  testDir: 'e2e', timeout: 90_000, fullyParallel: true, workers: 3,
  use: { viewport: { width: 640, height: 360 }, trace: 'retain-on-failure', screenshot: 'only-on-failure',
    launchOptions: { args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] } },
  webServer: [
    { command: 'npx vite --port 5190 --strictPort --host 127.0.0.1', url: 'http://127.0.0.1:5190/', env: { ROLLCALL_CACHE: 'node_modules/.vite-e2e' }, reuseExistingServer: false },
    { command: 'node tools/serve-sub.mjs 5191', url: 'http://127.0.0.1:5191/games/roll-call/', reuseExistingServer: false }
  ]
});
