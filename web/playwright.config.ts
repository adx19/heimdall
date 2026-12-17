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
    { name: "chromium", use: { ...devices["Desktop Chrome"] } },
    { name: "firefox", use: { ...devices["Desktop Firefox"] } },
    { name: "webkit", use: { ...devices["Desktop Safari"] } },
  ],
  webServer: {
    command: "pnpm exec vp dev",
    url: "http://localhost:5173",
    reuseExistingServer: false,
    env: testEnv,
  },
});
