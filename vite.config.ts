import { defineConfig } from "vite-plus";

export default defineConfig({
  fmt: {
    ignorePatterns: ["pnpm-lock.yaml", "**/dist/**", "**/.aws-sam/**"],
  },
  lint: {
    ignorePatterns: ["**/dist/**", "**/.aws-sam/**"],
    options: { typeAware: true, typeCheck: true },
    rules: {
      "no-console": ["error", { allow: ["error", "log"] }],
    },
  },
});
