import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { CreateTableCommand, DynamoDBClient, ListTablesCommand } from "@aws-sdk/client-dynamodb";
import { afterAll, beforeAll } from "vite-plus/test";
import { dynamoHubStore } from "../src/dynamo-hub-store.ts";
import { memoryHubStore } from "../src/memory-hub-store.ts";
import { hubStoreContract } from "./hub-store-contract.ts";

hubStoreContract("memory", async () => memoryHubStore());

// DynamoDB Local in Docker (Docker Desktop must be running). One container per test run,
// one fresh table per test. The keys and index match the Table in template.yaml.
const IMAGE = "amazon/dynamodb-local:3.3.2";
let container = "";
let client: DynamoDBClient;

beforeAll(async () => {
  try {
    container = execFileSync(
      "docker",
      [
        "run",
        "-d",
        "--rm",
        "-p",
        "127.0.0.1::8000",
        IMAGE,
        "-jar",
        "DynamoDBLocal.jar",
        "-inMemory",
      ],
      { encoding: "utf8" },
    ).trim();
  } catch {
    throw new Error("These tests need DynamoDB Local in Docker: start Docker Desktop first.");
  }
  const port = execFileSync("docker", ["port", container, "8000"], { encoding: "utf8" })
    .trim()
    .split(":")
    .at(-1);
  client = new DynamoDBClient({
    endpoint: `http://127.0.0.1:${port}`,
    region: "ap-southeast-2",
    credentials: { accessKeyId: "local", secretAccessKey: "local" },
  });
  for (let tries = 0; ; tries++) {
    try {
      await client.send(new ListTablesCommand({}));
      return;
    } catch (error) {
      if (tries > 60) throw error;
      await new Promise((resolve) => setTimeout(resolve, 250));
    }
  }
}, 60_000);

afterAll(() => {
  client?.destroy();
  if (container) execFileSync("docker", ["stop", container]);
});

hubStoreContract("DynamoDB", async () => {
  const tableName = `heimdall-${randomUUID()}`;
  await client.send(
    new CreateTableCommand({
      TableName: tableName,
      BillingMode: "PAY_PER_REQUEST",
      AttributeDefinitions: [
        { AttributeName: "pk", AttributeType: "S" },
        { AttributeName: "sk", AttributeType: "S" },
        { AttributeName: "byTime", AttributeType: "S" },
      ],
      KeySchema: [
        { AttributeName: "pk", KeyType: "HASH" },
        { AttributeName: "sk", KeyType: "RANGE" },
      ],
      LocalSecondaryIndexes: [
        {
          IndexName: "byTime",
          KeySchema: [
            { AttributeName: "pk", KeyType: "HASH" },
            { AttributeName: "byTime", KeyType: "RANGE" },
          ],
          Projection: { ProjectionType: "ALL" },
        },
      ],
    }),
  );
  return dynamoHubStore(tableName, client);
});
