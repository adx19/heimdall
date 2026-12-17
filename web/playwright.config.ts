import { defineConfig, devices } from "@playwright/test";

// Placeholder settings so the app starts without a deployed backend.
const testEnv = {
  VITE_REGION: "ap-southeast-2",
  VITE_USER_POOL_ID: "ap-southeast-2_Example00",
  VITE_USER_POOL_CLIENT_ID: "exampleclientid000000000000",
  VITE_API_URL: "http://localhost:5173/api-not-deployed",
};

export default defineConfig({
  testDir: "e2e",
  forbidOnly: !!process.env.CI,
  reporter: "list",
  use: { baseURL: "http://localhost:5173" },
  projects: [
    { name: "chromium", testIgnore: /clips/, use: { ...devices["Desktop Chrome"] } },
    { name: "firefox", testIgnore: /clips/, use: { ...devices["Desktop Firefox"] } },
    { name: "webkit", testIgnore: /clips/, use: { ...devices["Desktop Safari"] } },
    // Plays each test clip into the ear page through Chrome's fake microphone.
    {
      name: "clips",
      testMatch: /clips\.spec\.ts/,
      timeout: 90_000,
      use: { ...devices["Desktop Chrome"] },
    },
  ],
  webServer: {
    command: "pnpm exec vp dev",
    url: "http://localhost:5173",
    reuseExistingServer: false,
    env: testEnv,
  },
});
