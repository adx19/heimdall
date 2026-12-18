import { defineConfig, devices } from "@playwright/test";

// Demo scenarios (recorded as video) and the screenshots in docs/screenshots. Not part of
// `pnpm run check`: they run in real time (a missed alert takes a minute). Their own web server
// and hub, with the real repeat timings, so they can run alongside `pnpm run dev`.
// Run with `pnpm run demo` and `pnpm run screenshots`.

const WEB_URL = "http://localhost:5183";

export default defineConfig({
  testDir: "e2e",
  outputDir: "demo-output",
  reporter: "list",
  workers: 1,
  timeout: 240_000,
  use: { baseURL: WEB_URL },
  projects: [
    {
      name: "demo",
      testMatch: /demo\.spec\.ts/,
      use: { ...devices["Pixel 7"], video: { mode: "on", size: { width: 412, height: 839 } } },
    },
    { name: "screenshots", testMatch: /screenshots\.spec\.ts/ },
  ],
  webServer: [
    {
      command: "pnpm exec vp dev --port 5183 --strictPort --bypass-lock",
      url: WEB_URL,
      reuseExistingServer: false,
      // No AWS settings; the local hub; a throwaway public push key (the push service is faked).
      env: {
        VITE_REGION: "",
        VITE_USER_POOL_ID: "",
        VITE_USER_POOL_CLIENT_ID: "",
        VITE_API_URL: "",
        VITE_HUB_URL: "ws://localhost:5192",
        VITE_VAPID_PUBLIC_KEY:
          "BK7F85qPC8WrO0ecr8ZCat_c8RQTrHbcMkIezN4dUTikBvPyXd5VRCcSXOU6xiaIsprdzOrMix7wRw12H0EcYlo",
      },
    },
    {
      command: "pnpm --filter api run hub",
      port: 5192,
      reuseExistingServer: false,
      env: { HUB_PORT: "5192", PUSH_SENDER: "fake" },
    },
  ],
});
