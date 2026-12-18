import { GoneException, PostToConnectionCommand } from "@aws-sdk/client-apigatewaymanagementapi";
import type { Send } from "./hub.ts";

/** The part of ApiGatewayManagementApiClient this uses. */
type Poster = { send(command: PostToConnectionCommand): Promise<unknown> };

/**
 * Sends hub messages to WebSocket connections through API Gateway. A connection API Gateway no
 * longer has is "gone"; any other failure is logged and the connection is kept.
 */
export function apiGatewaySend(client: Poster): Send {
  return async (connectionId, message) => {
    try {
      await client.send(
        new PostToConnectionCommand({ ConnectionId: connectionId, Data: JSON.stringify(message) }),
      );
      return "sent";
    } catch (error) {
      if (error instanceof GoneException) return "gone";
      console.error("Send failed", error instanceof Error ? error.message : error);
      return "sent";
    }
  };
}
