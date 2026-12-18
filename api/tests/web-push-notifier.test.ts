import { WebPushError } from "web-push";
import { describe, expect, test } from "vite-plus/test";
import { webPushNotifier } from "../src/web-push-notifier.ts";

const vapid = { subject: "https://example.test", publicKey: "public", privateKey: "private" };
const subscription = { endpoint: "https://push.example/a", keys: { p256dh: "p", auth: "a" } };
const payload = {
  title: "Doorbell: Kitchen",
  alertId: "alert-1",
  at: "2026-12-18T10:00:00.000Z",
  vibrate: [200, 100, 200],
  ackUrl: "http://localhost:5190/push-ack",
};

function failingWith(statusCode: number) {
  return async () => {
    const error = new WebPushError("Received unexpected response code");
    error.statusCode = statusCode;
    throw error;
  };
}

describe("webPushNotifier", () => {
  test("sends the payload as JSON, urgent and short-lived, signed with the VAPID keys", async () => {
    const calls: unknown[][] = [];
    const notifier = webPushNotifier(vapid, async (...args) => {
      calls.push(args);
      return { statusCode: 201, body: "" };
    });
    expect(await notifier.send(subscription, payload)).toBe("sent");
    expect(calls).toEqual([
      [subscription, JSON.stringify(payload), { vapidDetails: vapid, TTL: 600, urgency: "high" }],
    ]);
  });

  test("a subscription the push service no longer knows (404 or 410) is expired", async () => {
    expect(await webPushNotifier(vapid, failingWith(410)).send(subscription, payload)).toBe(
      "expired",
    );
    expect(await webPushNotifier(vapid, failingWith(404)).send(subscription, payload)).toBe(
      "expired",
    );
  });

  test("other failures keep the subscription", async () => {
    expect(await webPushNotifier(vapid, failingWith(500)).send(subscription, payload)).toBe(
      "failed",
    );
    const offline = async () => {
      throw new Error("getaddrinfo ENOTFOUND");
    };
    expect(await webPushNotifier(vapid, offline).send(subscription, payload)).toBe("failed");
  });
});
