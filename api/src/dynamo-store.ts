import { DynamoDBClient, TransactionCanceledException } from "@aws-sdk/client-dynamodb";
import { DynamoDBDocumentClient, GetCommand, TransactWriteCommand } from "@aws-sdk/lib-dynamodb";
import { Home } from "@heimdall/shared";
import { z } from "zod";
import { HomeAlreadyExists, type HomeStore } from "./store.ts";

// Single table. Items:
//   pk USER#<sub>    sk HOME   -> { homeId }       (one home per user)
//   pk HOME#<homeId> sk META   -> { homeId, name, createdAt, ownerId }
const Membership = z.object({ homeId: z.uuid() });

export function dynamoStore(tableName: string): HomeStore {
  const db = DynamoDBDocumentClient.from(new DynamoDBClient({}));
  return {
    async createHome(ownerId, home) {
      try {
        await db.send(
          new TransactWriteCommand({
            TransactItems: [
              {
                Put: {
                  TableName: tableName,
                  Item: { pk: `USER#${ownerId}`, sk: "HOME", homeId: home.homeId },
                  ConditionExpression: "attribute_not_exists(pk)",
                },
              },
              {
                Put: {
                  TableName: tableName,
                  Item: { pk: `HOME#${home.homeId}`, sk: "META", ...home, ownerId },
                  ConditionExpression: "attribute_not_exists(pk)",
                },
              },
            ],
          }),
        );
      } catch (err) {
        if (
          err instanceof TransactionCanceledException &&
          err.CancellationReasons?.[0]?.Code === "ConditionalCheckFailed"
        ) {
          throw new HomeAlreadyExists();
        }
        throw err;
      }
    },
    async getHomeOf(ownerId) {
      const link = await db.send(
        new GetCommand({ TableName: tableName, Key: { pk: `USER#${ownerId}`, sk: "HOME" } }),
      );
      if (!link.Item) return undefined;
      const { homeId } = Membership.parse(link.Item);
      const item = await db.send(
        new GetCommand({ TableName: tableName, Key: { pk: `HOME#${homeId}`, sk: "META" } }),
      );
      if (!item.Item) return undefined;
      const { name, createdAt } = item.Item;
      return Home.parse({ homeId, name, createdAt });
    },
  };
}
