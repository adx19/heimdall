import { defineConfig, devices } from "@playwright/test";

// Placeholder settings so the app starts without a deployed backend.
const testEnv = {
  VITE_REGION: "ap-southeast-2",
  VITE_USER_POOL_ID: "ap-southeast-2_Example00",
  VITE_USER_POOL_CLIENT_ID: "exampleclientid000000000000",
  VITE_API_URL: "http://localhost:5180/api-not-deployed",
  VITE_HUB_URL: "",
};

// Empty values override any web/.env.local, so this server has no AWS settings.
const noAwsEnv = {
  VITE_REGION: "",
  VITE_USER_POOL_ID: "",
  VITE_USER_POOL_CLIENT_ID: "",
  VITE_API_URL: "",
  VITE_HUB_URL: "",
};
// No AWS settings, with the local hub (in memory, no sign-in) for ears and receivers.
const hubEnv = { ...noAwsEnv, VITE_HUB_URL: "ws://localhost:5191" };
const TEST_URL = "http://localhost:5180";
const NO_AWS_URL = "http://localhost:5181";
const HUB_URL = "http://localhost:5182";

export default defineConfig({
  testDir: "e2e",
  forbidOnly: !!process.env.CI,
  reporter: "list",
  use: { baseURL: TEST_URL },
  projects: [
    { name: "chromium", testIgnore: /clips|no-aws|hub/, use: { ...devices["Desktop Chrome"] } },
    { name: "firefox", testIgnore: /clips|no-aws|hub/, use: { ...devices["Desktop Firefox"] } },
    { name: "webkit", testIgnore: /clips|no-aws|hub/, use: { ...devices["Desktop Safari"] } },
    // The ear needs no AWS: these run against a server with the AWS settings left empty.
    {
      name: "no-aws",
      testMatch: /no-aws\.spec\.ts/,
      timeout: 60_000,
      use: { ...devices["Desktop Chrome"], baseURL: NO_AWS_URL },
    },
    // Plays each test clip into the ear page through Chrome's fake microphone.
    {
      name: "clips",
      testMatch: /clips\.spec\.ts/,
      timeout: 90_000,
      use: { ...devices["Desktop Chrome"], baseURL: NO_AWS_URL },
    },
    // An ear's events reaching receivers through the local hub.
    {
      name: "hub",
      testMatch: /hub\.spec\.ts/,
      timeout: 120_000,
      use: { ...devices["Desktop Chrome"], baseURL: HUB_URL },
    },
  ],
  webServer: [
    {
      command: "pnpm exec vp dev --port 5180 --strictPort --bypass-lock",
      url: TEST_URL,
      reuseExistingServer: false,
      env: testEnv,
    },
    {
      command: "pnpm exec vp dev --port 5181 --strictPort --bypass-lock",
      url: NO_AWS_URL,
      reuseExistingServer: false,
      env: noAwsEnv,
    },
    {
      command: "pnpm exec vp dev --port 5182 --strictPort --bypass-lock",
      url: HUB_URL,
      reuseExistingServer: false,
      env: hubEnv,
    },
    {
      command: "pnpm --filter api run hub",
      port: 5191,
      reuseExistingServer: false,
      env: { HUB_PORT: "5191" },
    },
  ],
});
