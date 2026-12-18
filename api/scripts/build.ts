import { build } from "esbuild";

await build({
  entryPoints: {
    "homes/index": "src/index.ts",
    "ws/index": "src/ws-lambda.ts",
    "push-ack/index": "src/push-ack-lambda.ts",
    "repeat/index": "src/repeat-lambda.ts",
  },
  outdir: "dist",
  outExtension: { ".js": ".mjs" },
  bundle: true,
  minify: true,
  sourcemap: false,
  platform: "node",
  target: "node24",
  format: "esm",
  banner: {
    js: "import { createRequire } from 'node:module'; const require = createRequire(import.meta.url);",
  },
  logLevel: "info",
});
