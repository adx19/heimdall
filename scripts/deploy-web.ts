// Builds the web app with the deployed stack's settings and publishes it to Amplify Hosting
// with a manual deploy. Uses the AWS CLI with whatever profile AWS_PROFILE names.
import { execFileSync } from "node:child_process";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { zipSync } from "fflate";
import { z } from "zod";

const STACK = "heimdall";
const BRANCH = "main";

function aws(...args: string[]): unknown {
  const out = execFileSync("aws", [...args, "--output", "json"], { encoding: "utf8" });
  return JSON.parse(out);
}

const Outputs = z.object({
  Region: z.string(),
  UserPoolId: z.string(),
  UserPoolClientId: z.string(),
  ApiUrl: z.url(),
  WebAppId: z.string(),
  WebUrl: z.url(),
});
const Stacks = z.object({
  Stacks: z.tuple([
    z.object({ Outputs: z.array(z.object({ OutputKey: z.string(), OutputValue: z.string() })) }),
  ]),
});

const stack = Stacks.parse(aws("cloudformation", "describe-stacks", "--stack-name", STACK));
const outputs = Outputs.parse(
  Object.fromEntries(stack.Stacks[0].Outputs.map((o) => [o.OutputKey, o.OutputValue])),
);

console.log("Building the web app");
execFileSync("pnpm", ["--filter", "@heimdall/web", "run", "build"], {
  stdio: "inherit",
  shell: process.platform === "win32",
  env: {
    ...process.env,
    VITE_REGION: outputs.Region,
    VITE_USER_POOL_ID: outputs.UserPoolId,
    VITE_USER_POOL_CLIENT_ID: outputs.UserPoolClientId,
    VITE_API_URL: outputs.ApiUrl,
  },
});

const dist = join(import.meta.dirname, "..", "web", "dist");
const files: Record<string, Uint8Array> = {};
function collect(dir: string) {
  for (const name of readdirSync(dir)) {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) collect(path);
    else files[relative(dist, path).replaceAll("\\", "/")] = readFileSync(path);
  }
}
collect(dist);
const zip = zipSync(files);

const Deployment = z.object({ jobId: z.string(), zipUploadUrl: z.url() });
const deployment = Deployment.parse(
  aws("amplify", "create-deployment", "--app-id", outputs.WebAppId, "--branch-name", BRANCH),
);

console.log(`Uploading ${Object.keys(files).length} files`);
const upload = await fetch(deployment.zipUploadUrl, {
  method: "PUT",
  headers: { "content-type": "application/zip" },
  body: zip,
});
if (!upload.ok) throw new Error(`Upload failed: ${upload.status}`);

aws(
  "amplify",
  "start-deployment",
  "--app-id",
  outputs.WebAppId,
  "--branch-name",
  BRANCH,
  "--job-id",
  deployment.jobId,
);

const Job = z.object({ job: z.object({ summary: z.object({ status: z.string() }) }) });
for (;;) {
  const { status } = Job.parse(
    aws(
      "amplify",
      "get-job",
      "--app-id",
      outputs.WebAppId,
      "--branch-name",
      BRANCH,
      "--job-id",
      deployment.jobId,
    ),
  ).job.summary;
  if (status === "SUCCEED") break;
  if (status === "FAILED" || status === "CANCELLED") throw new Error(`Deployment ${status}`);
  await new Promise((resolve) => setTimeout(resolve, 3000));
}

console.log(`Live at ${outputs.WebUrl}`);
