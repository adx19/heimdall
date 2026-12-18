import { z } from "zod";
import type { makeHub } from "./hub.ts";

/** What a notification's "Got it" posts: its subscription's endpoint and the alert. */
export const PushAck = z.object({ endpoint: z.url(), alertId: z.string().min(1).max(100) });

const MAX_BODY = 4096;

function parseBody(body: string | undefined, isBase64Encoded: boolean): unknown {
  if (!body || body.length > MAX_BODY) return undefined;
  try {
    return JSON.parse(isBase64Encoded ? Buffer.from(body, "base64").toString("utf8") : body);
  } catch {
    return undefined;
  }
}

/**
 * POST /push-ack, with no sign-in: a service worker has no token. The endpoint identifies the
 * device and its home, and only that device's push service knows it.
 */
export function makePushAckHandler(hub: Pick<ReturnType<typeof makeHub>, "ackFromPush">) {
  return async (event: { body?: string; isBase64Encoded: boolean }) => {
    const ack = PushAck.safeParse(parseBody(event.body, event.isBase64Encoded));
    if (!ack.success) return { statusCode: 400 };
    const done = await hub.ackFromPush(ack.data.endpoint, ack.data.alertId);
    return { statusCode: done ? 204 : 404 };
  };
}
