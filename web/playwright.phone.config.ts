import { defineConfig, devices } from "@playwright/test";

// The phone test (`pnpm run test:phone`): an Android phone on USB with debugging on.
// Uses the usual dev ports (5173, 5190) and settings (web/.env.local, api/.env), since the
// phone's notification permission and push subscription belong to http://localhost:5173.
// Stop `pnpm run dev` and `pnpm run hub` first.

export default defineConfig({
  testDir: "phone",
  outputDir: "phone-output/results",
  reporter: "list",
  workers: 1,
  use: { ...devices["Desktop Chrome"], baseURL: "http://localhost:5173" },
  webServer: [
    {
      command: "pnpm exec vp dev --host 127.0.0.1 --port 5173 --strictPort --bypass-lock",
      url: "http://127.0.0.1:5173",
      reuseExistingServer: false,
    },
    {
      command: "pnpm --filter api run hub",
      port: 5190,
      reuseExistingServer: false,
      env: { HUB_PORT: "5190" },
    },
  ],
});
