// Writes the deployed stack's settings to web/.env.production.local, builds the web app with them
// and publishes it to Amplify Hosting with a manual deploy. Uses the AWS CLI with whatever
// credentials it finds (AWS_PROFILE, keys in environment variables, ...); region from AWS_REGION.
import { execFileSync } from "node:child_process";
import { readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { join, relative } from "node:path";
import { zipSync } from "fflate";
import { z } from "zod";

const STACK = "heimdall";
const BRANCH = "main";
const { AWS_REGION: REGION, PUSH_KEYS_PATH } = z
  .object({
    AWS_REGION: z.string().min(1).default("ap-southeast-2"),
    PUSH_KEYS_PATH: z.string().default("/heimdall/push"),
  })
  .parse(process.env);

function aws(...args: string[]): unknown {
  const out = execFileSync("aws", [...args, "--region", REGION, "--output", "json"], {
    encoding: "utf8",
  });
  return JSON.parse(out);
}

const Outputs = z.object({
  Region: z.string(),
  UserPoolId: z.string(),
  UserPoolClientId: z.string(),
  ApiUrl: z.url(),
  HubUrl: z.url({ protocol: /^wss$/ }),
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

const PublicKey = z.object({ Parameter: z.object({ Value: z.string().min(1) }) });
const publicKey = PublicKey.parse(
  aws("ssm", "get-parameter", "--name", `${PUSH_KEYS_PATH}/public-key`),
).Parameter.Value;

// A production build reads this file over web/.env.local, so every setting is written here.
const settings = {
  VITE_REGION: outputs.Region,
  VITE_USER_POOL_ID: outputs.UserPoolId,
  VITE_USER_POOL_CLIENT_ID: outputs.UserPoolClientId,
  VITE_API_URL: outputs.ApiUrl,
  VITE_HUB_URL: outputs.HubUrl,
  VITE_VAPID_PUBLIC_KEY: publicKey,
};
writeFileSync(
  join(import.meta.dirname, "..", "web", ".env.production.local"),
  `# Written by scripts/deploy-web.ts from the ${STACK} stack. Not committed.\n${Object.entries(
    settings,
  )
    .map(([name, value]) => `${name}=${value}`)
    .join("\n")}\n`,
);
console.log("Wrote web/.env.production.local");

console.log("Building the web app");
execFileSync("pnpm", ["--filter", "@heimdall/web", "run", "build"], {
  stdio: "inherit",
  shell: process.platform === "win32",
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
/** A manual deploy of a small static site takes about a minute; give up well after that. */
const JOB_LIMIT_MS = 10 * 60_000;
const jobStarted = Date.now();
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
  if (Date.now() - jobStarted > JOB_LIMIT_MS)
    throw new Error(
      `Amplify job ${deployment.jobId} is still ${status} after 10 minutes. Check it in the Amplify console, then run pnpm run deploy:web again.`,
    );
  await new Promise((resolve) => setTimeout(resolve, 3000));
}

console.log(`Live at ${outputs.WebUrl}`);
