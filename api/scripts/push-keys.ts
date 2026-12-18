// Makes the VAPID key pair that signs push messages, once.
// The private key goes only into api/.env (git-ignored); the public key also goes into
// web/.env.local for the browser. Neither key is printed.
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { generateVAPIDKeys } from "web-push";

const API_ENV = join(import.meta.dirname, "..", ".env");
const WEB_ENV = join(import.meta.dirname, "..", "..", "web", ".env.local");
const SUBJECT = "https://github.com/adx19/heimdall";

function readEnv(path: string): Map<string, string> {
  const env = new Map<string, string>();
  if (!existsSync(path)) return env;
  for (const line of readFileSync(path, "utf8").split(/\r?\n/)) {
    const at = line.indexOf("=");
    if (at > 0 && !line.startsWith("#"))
      env.set(line.slice(0, at).trim(), line.slice(at + 1).trim());
  }
  return env;
}

/** Sets one variable in an env file, keeping every other line as it is. */
function setEnv(path: string, name: string, value: string) {
  const lines = existsSync(path) ? readFileSync(path, "utf8").split(/\r?\n/) : [];
  const at = lines.findIndex((line) => line.startsWith(`${name}=`));
  if (at >= 0) lines[at] = `${name}=${value}`;
  else lines.splice(lines.at(-1) === "" ? lines.length - 1 : lines.length, 0, `${name}=${value}`);
  writeFileSync(path, `${lines.join("\n").replace(/\n*$/, "")}\n`);
}

const api = readEnv(API_ENV);
let publicKey = api.get("VAPID_PUBLIC_KEY");
if (publicKey && api.get("VAPID_PRIVATE_KEY")) {
  console.log("Push keys already exist in api/.env; keeping them.");
} else {
  const keys = generateVAPIDKeys();
  publicKey = keys.publicKey;
  setEnv(API_ENV, "VAPID_PUBLIC_KEY", keys.publicKey);
  setEnv(API_ENV, "VAPID_PRIVATE_KEY", keys.privateKey);
  if (!api.get("VAPID_SUBJECT")) setEnv(API_ENV, "VAPID_SUBJECT", SUBJECT);
  console.log("Made new push keys in api/.env.");
}
setEnv(WEB_ENV, "VITE_VAPID_PUBLIC_KEY", publicKey);
console.log("Set the public key in web/.env.local.");
