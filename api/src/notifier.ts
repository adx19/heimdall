import type { PushSubscriptionData } from "@heimdall/shared";

/** What a receiver's service worker gets in a push, to show the notification. */
export type PushPayload = {
  title: string;
  alertId: string;
  at: string;
  vibrate: number[];
  /** Where the notification's "Got it" action acknowledges the alert. */
  ackUrl: string;
};

/** Sends one push. "expired" means the push service no longer knows the subscription (404 or 410). */
export interface Notifier {
  send(
    subscription: PushSubscriptionData,
    payload: PushPayload,
  ): Promise<"sent" | "expired" | "failed">;
}
