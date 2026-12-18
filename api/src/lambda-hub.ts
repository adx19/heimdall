import { randomUUID } from "node:crypto";
import { ApiGatewayManagementApiClient } from "@aws-sdk/client-apigatewaymanagementapi";
import { SFNClient } from "@aws-sdk/client-sfn";
import { GetParametersCommand, SSMClient } from "@aws-sdk/client-ssm";
import { z } from "zod";
import { apiGatewaySend } from "./apigw-send.ts";
import { dynamoHubStore } from "./dynamo-hub-store.ts";
import { dynamoStore } from "./dynamo-store.ts";
import { makeHub } from "./hub.ts";
import { stepFunctionsRepeater } from "./sfn-repeater.ts";
import { webPushNotifier } from "./web-push-notifier.ts";

const Env = z.object({
  TABLE_NAME: z.string().min(1),
  /** The WebSocket API's connection endpoint: https://<api id>.execute-api.<region>.amazonaws.com/<stage> */
  HUB_ENDPOINT: z.url(),
  /** The repeat loop. Set only where new alerts are made (the hub function). */
  REPEAT_STATE_MACHINE_ARN: z.string().startsWith("arn:").optional(),
});

const PushEnv = z.object({
  /** SSM path holding public-key (String) and private-key (SecureString). */
  PUSH_KEYS_PATH: z.string().startsWith("/"),
  VAPID_SUBJECT: z.string().min(1),
  ACK_URL: z.url(),
});

const PushKeys = z.object({
  Parameters: z
    .array(z.object({ Name: z.string(), Value: z.string().min(1) }))
    .length(2, "The push keys are missing from SSM."),
});

/** Reads the VAPID keys from SSM once per Lambda container. */
async function pushFromSsm() {
  const env = PushEnv.parse(process.env);
  const names = {
    publicKey: `${env.PUSH_KEYS_PATH}/public-key`,
    privateKey: `${env.PUSH_KEYS_PATH}/private-key`,
  };
  const { Parameters } = PushKeys.parse(
    await new SSMClient({}).send(
      new GetParametersCommand({
        Names: [names.publicKey, names.privateKey],
        WithDecryption: true,
      }),
    ),
  );
  const value = (name: string) => Parameters.find((p) => p.Name === name)?.Value ?? "";
  const notifier = webPushNotifier({
    subject: env.VAPID_SUBJECT,
    publicKey: value(names.publicKey),
    privateKey: value(names.privateKey),
  });
  return { notifier, ackUrl: env.ACK_URL };
}

/** The hub as the Lambda functions run it: DynamoDB, API Gateway, and push when asked for. */
export async function lambdaHub(options: { push: boolean }) {
  const env = Env.parse(process.env);
  return makeHub({
    homes: dynamoStore(env.TABLE_NAME),
    store: dynamoHubStore(env.TABLE_NAME),
    send: apiGatewaySend(new ApiGatewayManagementApiClient({ endpoint: env.HUB_ENDPOINT })),
    now: () => new Date(),
    newId: () => randomUUID(),
    push: options.push ? await pushFromSsm() : undefined,
    repeater: env.REPEAT_STATE_MACHINE_ARN
      ? stepFunctionsRepeater(new SFNClient({}), env.REPEAT_STATE_MACHINE_ARN)
      : undefined,
  });
}
