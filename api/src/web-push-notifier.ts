import { sendNotification as webPushSend, WebPushError, type VapidDetails } from "web-push";
import type { Notifier } from "./notifier.ts";

/** Seconds a push service keeps an alert for an offline phone. Older alerts are in the history. */
const TTL_SECONDS = 600;

/** A Notifier that sends Web Push messages, signed with the VAPID keys. */
export function webPushNotifier(
  vapid: VapidDetails,
  sendNotification: typeof webPushSend = webPushSend,
): Notifier {
  return {
    async send(subscription, payload) {
      try {
        await sendNotification(subscription, JSON.stringify(payload), {
          vapidDetails: vapid,
          TTL: TTL_SECONDS,
          urgency: "high",
        });
        return "sent";
      } catch (error) {
        if (error instanceof WebPushError && (error.statusCode === 404 || error.statusCode === 410))
          return "expired";
        console.error("Push failed", error instanceof Error ? error.message : error);
        return "failed";
      }
    },
  };
}
