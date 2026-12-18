import { createHash } from "node:crypto";
import { ConditionalCheckFailedException, DynamoDBClient } from "@aws-sdk/client-dynamodb";
import {
  DeleteCommand,
  DynamoDBDocumentClient,
  GetCommand,
  PutCommand,
  QueryCommand,
  UpdateCommand,
  type QueryCommandInput,
} from "@aws-sdk/lib-dynamodb";
import { Ack, Alert, PushSubscriptionData, Role } from "@heimdall/shared";
import { z } from "zod";
import type { HubStore } from "./hub-store.ts";

// Same single table as the homes. Items:
//   pk CONN#<connectionId>   sk CONN                 -> the connection (found by its id)
//   pk HOME#<homeId>         sk CONN#<connectionId>  -> the same connection (found by home)
//   pk HOME#<homeId>         sk CLAIM#<key>          -> { atMs } of the last alert claimed for key
//   pk HOME#<homeId>         sk ALERT#<alertId>      -> the alert, ack only once set; byTime sorts it
//   pk SUB#<endpoint hash>   sk SUB                  -> the subscription (found by its endpoint)
//   pk HOME#<homeId>         sk SUB#<endpoint hash>  -> the same subscription (found by home)
// Endpoints are hashed because a sort key holds at most 1024 bytes. The byTime local index
// ("<at>#<alertId>") holds only alerts and gives a home's newest first.

const StoredConnection = z.object({
  connectionId: z.string().min(1),
  homeId: z.string().min(1),
  role: Role.nullable(),
  device: z.string().nullable(),
});
const StoredSub = PushSubscriptionData.extend({ homeId: z.string().min(1), device: z.string() });
const StoredAlert = z.object({ ack: Ack.optional(), missed: z.literal(true).optional() }).loose();

const home = (homeId: string) => `HOME#${homeId}`;
const endpointKey = (endpoint: string) => createHash("sha256").update(endpoint).digest("base64url");

function toAlert(item: Record<string, unknown>): Alert {
  const { alertId, heard, room, at, ack, missed } = StoredAlert.parse(item);
  return Alert.parse({ alertId, heard, room, at, ack: ack ?? null, ...(missed && { missed }) });
}

export function dynamoHubStore(
  tableName: string,
  client: DynamoDBClient = new DynamoDBClient({}),
): HubStore {
  const db = DynamoDBDocumentClient.from(client, {
    marshallOptions: { removeUndefinedValues: true },
  });
  const TableName = tableName;

  async function get(pk: string, sk: string) {
    return (await db.send(new GetCommand({ TableName, Key: { pk, sk }, ConsistentRead: true })))
      .Item;
  }

  async function del(pk: string, sk: string) {
    await db.send(new DeleteCommand({ TableName, Key: { pk, sk } }));
  }

  async function queryAll(input: Omit<QueryCommandInput, "TableName">) {
    const items: Record<string, unknown>[] = [];
    let ExclusiveStartKey: QueryCommandInput["ExclusiveStartKey"];
    do {
      const page = await db.send(
        new QueryCommand({ ...input, TableName, ConsistentRead: true, ExclusiveStartKey }),
      );
      items.push(...(page.Items ?? []));
      ExclusiveStartKey = page.LastEvaluatedKey;
    } while (ExclusiveStartKey);
    return items;
  }

  const inHome = (homeId: string, prefix: string) =>
    queryAll({
      KeyConditionExpression: "pk = :pk AND begins_with(sk, :prefix)",
      ExpressionAttributeValues: { ":pk": home(homeId), ":prefix": prefix },
    });

  /** Runs a conditional write; false if its condition did not hold. */
  async function conditional(write: () => Promise<unknown>) {
    try {
      await write();
      return true;
    } catch (error) {
      if (error instanceof ConditionalCheckFailedException) return false;
      throw error;
    }
  }

  return {
    async putConnection(connection) {
      const { connectionId, homeId } = connection;
      await Promise.all([
        db.send(
          new PutCommand({
            TableName,
            Item: { pk: `CONN#${connectionId}`, sk: "CONN", ...connection },
          }),
        ),
        db.send(
          new PutCommand({
            TableName,
            Item: { pk: home(homeId), sk: `CONN#${connectionId}`, ...connection },
          }),
        ),
      ]);
    },

    async getConnection(connectionId) {
      const item = await get(`CONN#${connectionId}`, "CONN");
      return item && StoredConnection.parse(item);
    },

    async deleteConnection(connectionId) {
      const item = await get(`CONN#${connectionId}`, "CONN");
      if (!item) return;
      const { homeId } = StoredConnection.parse(item);
      await Promise.all([
        del(home(homeId), `CONN#${connectionId}`),
        del(`CONN#${connectionId}`, "CONN"),
      ]);
    },

    async connectionsIn(homeId) {
      return (await inHome(homeId, "CONN#")).map((item) => StoredConnection.parse(item));
    },

    async claimAlert(homeId, key, atMs, windowMs) {
      return conditional(() =>
        db.send(
          new PutCommand({
            TableName,
            Item: { pk: home(homeId), sk: `CLAIM#${key}`, atMs },
            ConditionExpression: "attribute_not_exists(pk) OR #atMs <= :cutoff",
            ExpressionAttributeNames: { "#atMs": "atMs" },
            ExpressionAttributeValues: { ":cutoff": atMs - windowMs },
          }),
        ),
      );
    },

    async putAlert(homeId, alert) {
      const { ack, ...rest } = alert;
      await db.send(
        new PutCommand({
          TableName,
          Item: {
            pk: home(homeId),
            sk: `ALERT#${alert.alertId}`,
            byTime: `${alert.at}#${alert.alertId}`,
            ...rest,
            ack: ack ?? undefined,
          },
        }),
      );
    },

    async getAlert(homeId, alertId) {
      const item = await get(home(homeId), `ALERT#${alertId}`);
      return item && toAlert(item);
    },

    async setAck(homeId, alertId, ack) {
      return conditional(() =>
        db.send(
          new UpdateCommand({
            TableName,
            Key: { pk: home(homeId), sk: `ALERT#${alertId}` },
            UpdateExpression: "SET #ack = :ack",
            ConditionExpression: "attribute_exists(pk) AND attribute_not_exists(#ack)",
            ExpressionAttributeNames: { "#ack": "ack" },
            ExpressionAttributeValues: { ":ack": ack },
          }),
        ),
      );
    },

    async setMissed(homeId, alertId) {
      return conditional(() =>
        db.send(
          new UpdateCommand({
            TableName,
            Key: { pk: home(homeId), sk: `ALERT#${alertId}` },
            UpdateExpression: "SET #missed = :true",
            ConditionExpression:
              "attribute_exists(pk) AND attribute_not_exists(#ack) AND attribute_not_exists(#missed)",
            ExpressionAttributeNames: { "#ack": "ack", "#missed": "missed" },
            ExpressionAttributeValues: { ":true": true },
          }),
        ),
      );
    },

    async recentAlerts(homeId, limit) {
      const page = await db.send(
        new QueryCommand({
          TableName,
          IndexName: "byTime",
          KeyConditionExpression: "pk = :pk",
          ExpressionAttributeValues: { ":pk": home(homeId) },
          ScanIndexForward: false,
          Limit: limit,
          ConsistentRead: true,
        }),
      );
      return (page.Items ?? []).map(toAlert);
    },

    async putSubscription(subscription) {
      const key = endpointKey(subscription.endpoint);
      const earlier = await get(`SUB#${key}`, "SUB");
      if (earlier) {
        const { homeId } = StoredSub.parse(earlier);
        if (homeId !== subscription.homeId) await del(home(homeId), `SUB#${key}`);
      }
      await Promise.all([
        db.send(
          new PutCommand({ TableName, Item: { pk: `SUB#${key}`, sk: "SUB", ...subscription } }),
        ),
        db.send(
          new PutCommand({
            TableName,
            Item: { pk: home(subscription.homeId), sk: `SUB#${key}`, ...subscription },
          }),
        ),
      ]);
    },

    async getSubscription(endpoint) {
      const item = await get(`SUB#${endpointKey(endpoint)}`, "SUB");
      return item && StoredSub.parse(item);
    },

    async deleteSubscription(endpoint) {
      const key = endpointKey(endpoint);
      const item = await get(`SUB#${key}`, "SUB");
      if (!item) return;
      const { homeId } = StoredSub.parse(item);
      await Promise.all([del(home(homeId), `SUB#${key}`), del(`SUB#${key}`, "SUB")]);
    },

    async subscriptionsIn(homeId) {
      return (await inHome(homeId, "SUB#")).map((item) => StoredSub.parse(item));
    },
  };
}
