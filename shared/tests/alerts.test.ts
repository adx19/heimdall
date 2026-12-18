import { describe, expect, test } from "vite-plus/test";
import { VIBRATION, alertTitle } from "../src/alerts.ts";
import { ClientMessage } from "../src/messages.ts";

const subscription = {
  endpoint: "https://fcm.googleapis.com/fcm/send/abc123",
  expirationTime: null,
  keys: { p256dh: "BNcR...", auth: "tBHI..." },
};

describe("alertTitle", () => {
  test("names the sound and the room", () => {
    expect(alertTitle({ kind: "sound", sound: "doorbell" }, "Front door")).toBe(
      "Doorbell: Front door",
    );
    expect(alertTitle({ kind: "sound", sound: "smoke_alarm" }, "Kitchen")).toBe(
      "Smoke alarm: Kitchen",
    );
  });

  test("names the cooker's whistle count and the room", () => {
    expect(alertTitle({ kind: "cooker_done", target: 3 }, "Kitchen")).toBe(
      "Cooker done: 3 whistles, Kitchen",
    );
  });
});

test("each alert has its own vibration pattern", () => {
  const patterns = Object.values(VIBRATION).map((p) => p.join(","));
  expect(new Set(patterns).size).toBe(patterns.length);
  expect(Object.keys(VIBRATION).sort()).toEqual([
    "baby_crying",
    "cooker_done",
    "doorbell",
    "smoke_alarm",
  ]);
});

describe("subscribe message", () => {
  test("accepts a browser push subscription", () => {
    expect(ClientMessage.parse({ type: "subscribe", subscription })).toEqual({
      type: "subscribe",
      subscription: { endpoint: subscription.endpoint, keys: subscription.keys },
    });
  });

  test("rejects a push service that is not https, or missing keys", () => {
    expect(
      ClientMessage.safeParse({
        type: "subscribe",
        subscription: { ...subscription, endpoint: "http://push.example/abc" },
      }).success,
    ).toBe(false);
    expect(
      ClientMessage.safeParse({
        type: "subscribe",
        subscription: { endpoint: subscription.endpoint },
      }).success,
    ).toBe(false);
  });
});
