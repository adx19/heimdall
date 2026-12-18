import type { ClientMessage, Home, ServerMessage } from "@heimdall/shared";
import { beforeEach, describe, expect, test } from "vite-plus/test";
import { makeHub, SAME_SOUND_WINDOW_MS } from "../src/hub.ts";
import { memoryHubStore } from "../src/memory-hub-store.ts";
import { memoryStore } from "./memory-store.ts";

const T0 = Date.parse("2026-12-18T10:00:00.000Z");

function home(homeId: string, name: string): Home {
  return { homeId, name, createdAt: "2026-12-17T10:00:00.000Z" };
}

let clock: number;
let sent: Map<string, ServerMessage[]>;
let gone: Set<string>;
let hub: ReturnType<typeof makeHub>;
let hubStore: ReturnType<typeof memoryHubStore>;

beforeEach(async () => {
  clock = T0;
  sent = new Map();
  gone = new Set();
  const homes = memoryStore();
  await homes.createHome("alice", home("11111111-1111-4111-8111-111111111111", "Alice's flat"));
  await homes.createHome("bob", home("22222222-2222-4222-8222-222222222222", "Bob's house"));
  hubStore = memoryHubStore();
  let ids = 0;
  hub = makeHub({
    homes,
    store: hubStore,
    send: async (connectionId, message) => {
      if (gone.has(connectionId)) return "gone";
      sent.set(connectionId, [...(sent.get(connectionId) ?? []), message]);
      return "sent";
    },
    now: () => new Date(clock),
    newId: () => `alert-${++ids}`,
  });
});

async function say(connectionId: string, message: ClientMessage) {
  await hub.receive(connectionId, JSON.stringify(message));
}

async function join(
  connectionId: string,
  userId: string,
  role: "ear" | "receiver" | "both",
  device: string,
) {
  expect(await hub.connect(connectionId, userId)).toEqual({ ok: true });
  await say(connectionId, { type: "join", role, device });
}

function received(connectionId: string, type?: ServerMessage["type"]): ServerMessage[] {
  const all = sent.get(connectionId) ?? [];
  return type ? all.filter((m) => m.type === type) : all;
}

const doorbell = { type: "event", heard: { kind: "sound", sound: "doorbell" } } as const;

describe("connecting", () => {
  test("a user without a home is refused", async () => {
    expect(await hub.connect("c1", "carol")).toEqual({
      ok: false,
      error: "Create your home first.",
    });
  });

  test("joining is confirmed", async () => {
    await join("phone", "alice", "receiver", "My phone");
    expect(received("phone", "joined")).toEqual([
      { type: "joined", role: "receiver", device: "My phone" },
    ]);
  });
});

describe("routing an ear's event", () => {
  test("reaches every receiver in the same home, and no other home", async () => {
    await join("kitchen", "alice", "ear", "Kitchen");
    await join("hall", "alice", "ear", "Hall");
    await join("phone", "alice", "receiver", "My phone");
    await join("tablet", "alice", "both", "Tablet");
    await join("bobs-phone", "bob", "receiver", "Bob's phone");

    await say("kitchen", doorbell);

    const alert = {
      type: "alert",
      alert: {
        alertId: "alert-1",
        heard: { kind: "sound", sound: "doorbell" },
        room: "Kitchen",
        at: "2026-12-18T10:00:00.000Z",
        ack: null,
      },
    };
    expect(received("phone", "alert")).toEqual([alert]);
    expect(received("tablet", "alert")).toEqual([alert]);
    expect(received("hall", "alert")).toEqual([]);
    expect(received("kitchen", "alert")).toEqual([]);
    expect(received("bobs-phone", "alert")).toEqual([]);
  });

  test("single-device mode: a phone that is both ear and receiver gets its own alert", async () => {
    await join("phone", "alice", "both", "My phone");
    await say("phone", { type: "event", heard: { kind: "sound", sound: "baby_crying" } });
    expect(received("phone", "alert")).toHaveLength(1);
  });

  test("two ears hearing the same doorbell close together give one alert", async () => {
    await join("kitchen", "alice", "ear", "Kitchen");
    await join("hall", "alice", "ear", "Hall");
    await join("phone", "alice", "receiver", "My phone");

    await say("hall", doorbell);
    clock += 3_000;
    await say("kitchen", doorbell);
    expect(received("phone", "alert")).toHaveLength(1);

    clock += SAME_SOUND_WINDOW_MS;
    await say("kitchen", doorbell);
    expect(received("phone", "alert")).toHaveLength(2);
  });

  test("different sounds close together each alert", async () => {
    await join("kitchen", "alice", "ear", "Kitchen");
    await join("phone", "alice", "receiver", "My phone");
    await say("kitchen", doorbell);
    await say("kitchen", { type: "event", heard: { kind: "sound", sound: "smoke_alarm" } });
    expect(received("phone", "alert")).toHaveLength(2);
  });

  test("the same doorbell in two different homes alerts both", async () => {
    await join("alice-ear", "alice", "ear", "Hall");
    await join("alice-phone", "alice", "receiver", "My phone");
    await join("bob-ear", "bob", "ear", "Hall");
    await join("bob-phone", "bob", "receiver", "Bob's phone");
    await say("alice-ear", doorbell);
    await say("bob-ear", doorbell);
    expect(received("alice-phone", "alert")).toHaveLength(1);
    expect(received("bob-phone", "alert")).toHaveLength(1);
  });

  test("a whistle count updates receivers; reaching the target is an alert", async () => {
    await join("kitchen", "alice", "ear", "Kitchen");
    await join("phone", "alice", "receiver", "My phone");

    await say("kitchen", { type: "event", heard: { kind: "whistle", n: 1, target: 2 } });
    expect(received("phone", "whistle")).toEqual([
      { type: "whistle", room: "Kitchen", n: 1, target: 2, at: "2026-12-18T10:00:00.000Z" },
    ]);
    expect(received("phone", "alert")).toEqual([]);

    await say("kitchen", { type: "event", heard: { kind: "whistle", n: 2, target: 2 } });
    await say("kitchen", { type: "event", heard: { kind: "cooker_done", target: 2 } });
    expect(received("phone", "whistle")).toHaveLength(2);
    expect(received("phone", "alert").map((m) => m.type === "alert" && m.alert.heard)).toEqual([
      { kind: "cooker_done", target: 2 },
    ]);
  });

  test("an event before joining, or from a receiver, is refused", async () => {
    await hub.connect("new", "alice");
    await say("new", doorbell);
    await join("phone", "alice", "receiver", "My phone");
    await say("phone", doorbell);
    expect(received("new")).toEqual([{ type: "error", error: "Join as an ear first." }]);
    expect(received("phone", "error")).toEqual([{ type: "error", error: "Join as an ear first." }]);
    expect(received("phone", "alert")).toEqual([]);
  });

  test("a message that is not understood gets an error", async () => {
    await join("kitchen", "alice", "ear", "Kitchen");
    await hub.receive("kitchen", "not json");
    await hub.receive(
      "kitchen",
      JSON.stringify({ type: "event", heard: { kind: "sound", sound: "dog" } }),
    );
    expect(received("kitchen", "error")).toEqual([
      { type: "error", error: "That message was not understood." },
      { type: "error", error: "That message was not understood." },
    ]);
  });
});

describe("acknowledging", () => {
  test("reaches everyone in the home and is kept with the alert", async () => {
    await join("kitchen", "alice", "ear", "Kitchen");
    await join("phone", "alice", "receiver", "My phone");
    await join("partner", "alice", "receiver", "Partner's phone");
    await join("bobs-phone", "bob", "receiver", "Bob's phone");
    await say("kitchen", doorbell);

    clock += 5_000;
    await say("partner", { type: "ack", alertId: "alert-1" });

    const acked = {
      type: "acked",
      alertId: "alert-1",
      ack: { by: "Partner's phone", at: "2026-12-18T10:00:05.000Z" },
    };
    expect(received("phone", "acked")).toEqual([acked]);
    expect(received("partner", "acked")).toEqual([acked]);
    expect(received("kitchen", "acked")).toEqual([acked]);
    expect(received("bobs-phone", "acked")).toEqual([]);

    await join("late", "alice", "receiver", "Late phone");
    const history = received("late", "history")[0];
    expect(history?.type === "history" && history.alerts[0]?.ack).toEqual(acked.ack);
  });

  test("a second acknowledgement keeps the first and is not sent again to everyone", async () => {
    await join("kitchen", "alice", "ear", "Kitchen");
    await join("phone", "alice", "receiver", "My phone");
    await join("partner", "alice", "receiver", "Partner's phone");
    await say("kitchen", doorbell);
    await say("phone", { type: "ack", alertId: "alert-1" });
    clock += 1_000;
    await say("partner", { type: "ack", alertId: "alert-1" });

    expect(received("phone", "acked")).toHaveLength(1);
    expect(received("partner", "acked")).toEqual([
      {
        type: "acked",
        alertId: "alert-1",
        ack: { by: "My phone", at: "2026-12-18T10:00:00.000Z" },
      },
      {
        type: "acked",
        alertId: "alert-1",
        ack: { by: "My phone", at: "2026-12-18T10:00:00.000Z" },
      },
    ]);
  });

  test("an alert from another home cannot be acknowledged", async () => {
    await join("alice-ear", "alice", "ear", "Hall");
    await join("alice-phone", "alice", "receiver", "My phone");
    await join("bobs-phone", "bob", "receiver", "Bob's phone");
    await say("alice-ear", doorbell);

    await say("bobs-phone", { type: "ack", alertId: "alert-1" });
    expect(received("bobs-phone", "error")).toEqual([
      { type: "error", error: "That alert was not found." },
    ]);
    expect(received("alice-phone", "acked")).toEqual([]);
  });
});

describe("history", () => {
  test("a receiver that was offline sees the alerts when it joins, newest first", async () => {
    await join("kitchen", "alice", "ear", "Kitchen");
    await say("kitchen", doorbell);
    clock += 60_000;
    await say("kitchen", { type: "event", heard: { kind: "sound", sound: "smoke_alarm" } });

    await join("phone", "alice", "receiver", "My phone");
    const history = received("phone", "history");
    expect(history).toHaveLength(1);
    expect(history[0]?.type === "history" && history[0].alerts.map((a) => a.heard)).toEqual([
      { kind: "sound", sound: "smoke_alarm" },
      { kind: "sound", sound: "doorbell" },
    ]);
  });

  test("an ear gets no history", async () => {
    await join("kitchen", "alice", "ear", "Kitchen");
    expect(received("kitchen", "history")).toEqual([]);
  });
});

describe("connections that go away", () => {
  test("a disconnected device gets nothing more", async () => {
    await join("kitchen", "alice", "ear", "Kitchen");
    await join("phone", "alice", "receiver", "My phone");
    await hub.disconnect("phone");
    await say("kitchen", doorbell);
    expect(received("phone", "alert")).toEqual([]);
  });

  test("a connection that has gone without saying so is removed when sending fails", async () => {
    await join("kitchen", "alice", "ear", "Kitchen");
    await join("phone", "alice", "receiver", "My phone");
    gone.add("phone");
    await say("kitchen", doorbell);
    expect(await hubStore.getConnection("phone")).toBeUndefined();
  });
});
