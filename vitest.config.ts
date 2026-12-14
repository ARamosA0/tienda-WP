import { defineConfig } from "vitest/config";

// Vitest corre las pruebas de lógica (*.test.ts). Las de e2e/*.spec.ts son de Playwright.
export default defineConfig({
  test: { include: ["**/*.test.ts"] },
});
