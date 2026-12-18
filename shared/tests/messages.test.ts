import { describe, expect, test } from "vite-plus/test";
import { ClientMessage, ServerMessage, heardFrom } from "../src/messages.ts";

describe("ClientMessage", () => {
  test("accepts a join, an event and an ack", () => {
    expect(ClientMessage.parse({ type: "join", role: "ear", device: " Kitchen " })).toEqual({
      type: "join",
      role: "ear",
      device: "Kitchen",
    });
    expect(
      ClientMessage.parse({ type: "event", heard: { kind: "sound", sound: "doorbell" } }).type,
    ).toBe("event");
    expect(
      ClientMessage.parse({ type: "event", heard: { kind: "whistle", n: 2, target: 3 } }).type,
    ).toBe("event");
    expect(ClientMessage.parse({ type: "ack", alertId: "a1" }).type).toBe("ack");
  });

  test("an event carries only the label: extra fields such as audio are rejected", () => {
    expect(
      ClientMessage.safeParse({
        type: "event",
        heard: { kind: "sound", sound: "doorbell" },
        audio: "UklGRg==",
      }).success,
    ).toBe(false);
    expect(
      ClientMessage.safeParse({
        type: "event",
        heard: { kind: "sound", sound: "doorbell", audio: "UklGRg==" },
      }).success,
    ).toBe(false);
  });

  test("rejects unknown sounds, empty device names and unknown types", () => {
    expect(
      ClientMessage.safeParse({ type: "event", heard: { kind: "sound", sound: "dog" } }).success,
    ).toBe(false);
    expect(
      ClientMessage.safeParse({ type: "event", heard: { kind: "sound", sound: "whistle" } })
        .success,
    ).toBe(false);
    expect(ClientMessage.safeParse({ type: "join", role: "ear", device: "  " }).success).toBe(
      false,
    );
    expect(ClientMessage.safeParse({ type: "hello" }).success).toBe(false);
  });
});

describe("ServerMessage", () => {
  test("accepts an alert with its acknowledgement", () => {
    const msg = {
      type: "alert",
      alert: {
        alertId: "a1",
        heard: { kind: "sound", sound: "smoke_alarm" },
        room: "Kitchen",
        at: "2026-12-18T10:00:00.000Z",
        ack: { by: "My phone", at: "2026-12-18T10:00:05.000Z" },
      },
    };
    expect(ServerMessage.parse(msg)).toEqual(msg);
  });

  test("a whistle count is not an alert", () => {
    expect(
      ServerMessage.safeParse({
        type: "alert",
        alert: {
          alertId: "a1",
          heard: { kind: "whistle", n: 1, target: 3 },
          room: "Kitchen",
          at: "2026-12-18T10:00:00.000Z",
          ack: null,
        },
      }).success,
    ).toBe(false);
  });
});

describe("heardFrom", () => {
  test("turns ear events into what is sent", () => {
    expect(heardFrom({ type: "sound", sound: "doorbell", t: 0 })).toEqual({
      kind: "sound",
      sound: "doorbell",
    });
    expect(heardFrom({ type: "whistle", n: 2, target: 3, t: 0 })).toEqual({
      kind: "whistle",
      n: 2,
      target: 3,
    });
    expect(heardFrom({ type: "target_reached", target: 3, t: 0 })).toEqual({
      kind: "cooker_done",
      target: 3,
    });
  });

  test("a whistle sound event is sent only as its count", () => {
    expect(heardFrom({ type: "sound", sound: "whistle", t: 0 })).toBeNull();
  });
});
