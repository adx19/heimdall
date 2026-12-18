// Makes sure the deployed hub has its push keys in SSM Parameter Store, making them once:
// <path>/public-key as a String and <path>/private-key as a SecureString. Run by the deploy
// script. Credentials and region come from the AWS SDK's usual sources (AWS_PROFILE, keys in
// environment variables, AWS_REGION). No key is printed.
import {
  GetParameterCommand,
  ParameterNotFound,
  PutParameterCommand,
  SSMClient,
} from "@aws-sdk/client-ssm";
import { generateVAPIDKeys } from "web-push";
import { z } from "zod";

const { PUSH_KEYS_PATH: path } = z
  .object({
    PUSH_KEYS_PATH: z
      .string()
      .regex(/^(\/[\w.-]+)+$/)
      .default("/heimdall/push"),
  })
  .parse(process.env);
const ssm = new SSMClient({});

async function exists(name: string) {
  try {
    await ssm.send(new GetParameterCommand({ Name: name }));
    return true;
  } catch (error) {
    if (error instanceof ParameterNotFound) return false;
    throw error;
  }
}

if ((await exists(`${path}/public-key`)) && (await exists(`${path}/private-key`))) {
  console.log(`Push keys found in SSM under ${path}; keeping them.`);
} else {
  const keys = generateVAPIDKeys();
  await ssm.send(
    new PutParameterCommand({
      Name: `${path}/private-key`,
      Value: keys.privateKey,
      Type: "SecureString",
      Overwrite: true,
    }),
  );
  await ssm.send(
    new PutParameterCommand({
      Name: `${path}/public-key`,
      Value: keys.publicKey,
      Type: "String",
      Overwrite: true,
    }),
  );
  console.log(`Made new push keys in SSM under ${path}.`);
}
