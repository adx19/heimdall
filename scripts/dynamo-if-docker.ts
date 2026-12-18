// Part of pnpm run check: runs the DynamoDB Local store tests (pnpm run check:dynamo) when
// Docker is reachable, and skips them otherwise.
import { execFileSync } from "node:child_process";

function dockerRunning() {
  try {
    execFileSync("docker", ["info", "--format", "{{.ServerVersion}}"], {
      stdio: "ignore",
      timeout: 20_000,
    });
    return true;
  } catch {
    return false;
  }
}

if (dockerRunning()) {
  execFileSync("pnpm", ["run", "check:dynamo"], {
    stdio: "inherit",
    shell: process.platform === "win32",
  });
} else {
  console.log("skipped: Docker not running");
}
