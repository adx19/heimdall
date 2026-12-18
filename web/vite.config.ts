import react from "@vitejs/plugin-react";
import { defineConfig } from "vite-plus";

export default defineConfig({
  plugins: [react()],
  server: { port: 5173, strictPort: true },
  // Unit tests only; the browser tests in e2e/ run under Playwright.
  test: { include: ["src/**/*.test.ts"] },
});
