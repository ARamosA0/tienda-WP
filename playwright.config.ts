import { defineConfig, devices } from "@playwright/test";

// Las pruebas usan Supabase local (npx supabase start), con las mismas
// variables que la app en desarrollo.
process.loadEnvFile(".env.local");

export default defineConfig({
  testDir: "./e2e",
  use: { baseURL: "http://localhost:3000" },
  projects: [
    { name: "escritorio", use: { ...devices["Desktop Chrome"] } },
    { name: "movil", use: { ...devices["Pixel 7"] } },
  ],
  webServer: [
    {
      command: "npm run dev",
      url: "http://localhost:3000",
      reuseExistingServer: true,
    },
    {
      command: "node e2e/meta-falso.ts",
      url: `${process.env.META_GRAPH_URL}/salud`,
      reuseExistingServer: true,
    },
    {
      command: "node e2e/mercadopago-falso.ts",
      url: `${process.env.MP_API_URL}/salud`,
      reuseExistingServer: true,
    },
  ],
});
