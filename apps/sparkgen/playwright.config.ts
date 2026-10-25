import { defineConfig, devices } from '@playwright/test';

// Front en dev : Vite écoute sur 5174 (strictPort dans vite.config.ts). SPARKGEN_E2E_URL permet de viser un autre serveur.
const baseURL = process.env.SPARKGEN_E2E_URL ?? 'http://localhost:5174/gen/';

export default defineConfig({
  testDir: './e2e',
  outputDir: './test-results',
  timeout: 30_000,
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  // Le rapport HTML contient les captures jointes par les tests : c'est ce qu'on montre.
  reporter: [['list'], ['html', { open: 'never', outputFolder: 'playwright-report' }]],
  use: {
    baseURL,
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
  },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
  // Démarre le front et l'API si rien ne tourne déjà sur baseURL.
  webServer: {
    command: 'npm run dev',
    url: baseURL,
    reuseExistingServer: !process.env.CI,
    timeout: 60_000,
  },
});
