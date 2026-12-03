import { defineConfig, devices } from "@playwright/test";

/**
 * Pruebas de navegador contra el build de producción (`npm run build` antes) y
 * un Supabase local (`supabase start`). Ver e2e/README.md.
 */
const PORT = Number(process.env.E2E_PORT ?? 3000);

export default defineConfig({
  testDir: "e2e",
  // Antes de todo: calentar Realtime (ver e2e/global-setup.ts).
  globalSetup: "./e2e/global-setup.ts",
  // Las pruebas comparten una base: de a una, en orden.
  workers: 1,
  fullyParallel: false,
  retries: process.env.CI ? 1 : 0,
  timeout: 90_000,
  expect: { timeout: 15_000 },
  reporter: process.env.CI ? [["list"], ["html", { open: "never" }]] : "list",
  use: {
    baseURL: `http://localhost:${PORT}`,
    locale: "es-AR",
    timezoneId: "America/Argentina/Buenos_Aires",
    trace: "retain-on-failure",
  },
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"] } }],
  webServer: {
    command: `npm run start -- -p ${PORT}`,
    url: `http://localhost:${PORT}/api/health`,
    reuseExistingServer: !process.env.CI,
    timeout: 120_000,
  },
});
