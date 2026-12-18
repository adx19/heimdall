import { z } from "zod";
import type { makeHub } from "./hub.ts";

/** The largest message a device sends is a push subscription, well under this. */
const MAX_MESSAGE = 4096;

const WsEvent = z.object({
  requestContext: z.object({ routeKey: z.string(), connectionId: z.string().min(1) }),
  queryStringParameters: z.record(z.string(), z.string()).nullish(),
  body: z.string().nullish(),
  isBase64Encoded: z.boolean().optional(),
});

/**
 * The API Gateway WebSocket routes, wrapping the hub. $connect checks the Cognito ID token the
 * web app sends as ?token= (a browser cannot set headers on a WebSocket).
 */
export function makeWsHandler(deps: {
  hub: Pick<ReturnType<typeof makeHub>, "connect" | "disconnect" | "receive">;
  /** The user id (sub) of a valid ID token, or null. */
  verifyToken: (token: string) => Promise<string | null>;
}) {
  const { hub, verifyToken } = deps;
  return async (raw: unknown): Promise<{ statusCode: number }> => {
    const event = WsEvent.parse(raw);
    const { routeKey, connectionId } = event.requestContext;
    switch (routeKey) {
      case "$connect": {
        const token = event.queryStringParameters?.token;
        const userId = token ? await verifyToken(token) : null;
        if (!userId) return { statusCode: 401 };
        const joined = await hub.connect(connectionId, userId);
        return { statusCode: joined.ok ? 200 : 403 };
      }
      case "$disconnect":
        await hub.disconnect(connectionId);
        return { statusCode: 200 };
      default: {
        const body = event.body;
        if (body && !event.isBase64Encoded && body.length <= MAX_MESSAGE)
          await hub.receive(connectionId, body);
        return { statusCode: 200 };
      }
    }
  };
}
