import type { ClientMessage, Home, PushSubscriptionData, ServerMessage } from "@heimdall/shared";
import { beforeEach, describe, expect, test } from "vite-plus/test";
import { makeHub, SAME_SOUND_WINDOW_MS } from "../src/hub.ts";
import type { HubStore } from "../src/hub-store.ts";
import { memoryHubStore } from "../src/memory-hub-store.ts";
import type { Notifier, PushPayload } from "../src/notifier.ts";
import { memoryStore } from "./memory-store.ts";

const T0 = Date.parse("2026-12-18T10:00:00.000Z");
const ACK_URL = "http://localhost:5190/push-ack";

function home(homeId: string): Home {
  return { homeId, name: homeId, createdAt: "2026-12-17T10:00:00.000Z" };
}

function subscription(name: string): PushSubscriptionData {
  return {
    endpoint: `https://push.example/${name}`,
    keys: { p256dh: `p256dh-${name}`, auth: `auth-${name}` },
  };
}

let clock: number;
let sent: Map<string, ServerMessage[]>;
let pushes: { endpoint: string; payload: PushPayload }[];
let expired: Set<string>;
let store: HubStore;
let hub: ReturnType<typeof makeHub>;

beforeEach(async () => {
  clock = T0;
  sent = new Map();
  pushes = [];
  expired = new Set();
  const homes = memoryStore();
  await homes.createHome("alice", home("11111111-1111-4111-8111-111111111111"));
  await homes.createHome("bob", home("22222222-2222-4222-8222-222222222222"));
  store = memoryHubStore();
  const notifier: Notifier = {
    async send(sub, payload) {
      if (expired.has(sub.endpoint)) return "expired";
      pushes.push({ endpoint: sub.endpoint, payload });
      return "sent";
    },
  };
  let ids = 0;
  hub = makeHub({
    homes,
    store,
    send: async (connectionId, message) => {
      sent.set(connectionId, [...(sent.get(connectionId) ?? []), message]);
      return "sent";
    },
    now: () => new Date(clock),
    newId: () => `alert-${++ids}`,
    push: { notifier, ackUrl: ACK_URL },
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
  await hub.connect(connectionId, userId);
  await say(connectionId, { type: "join", role, device });
}

async function subscribe(connectionId: string, name: string) {
  await say(connectionId, { type: "subscribe", subscription: subscription(name) });
}

const received = (connectionId: string, type: ServerMessage["type"]) =>
  (sent.get(connectionId) ?? []).filter((m) => m.type === type);
const pushedTo = (name: string) =>
  pushes.filter((p) => p.endpoint === subscription(name).endpoint).map((p) => p.payload);

const doorbell = { type: "event", heard: { kind: "sound", sound: "doorbell" } } as const;

describe("subscribing", () => {
  test("a receiver's subscription is stored for its home and confirmed", async () => {
    await join("phone", "alice", "receiver", "My phone");
    await subscribe("phone", "phone");
    expect(received("phone", "subscribed")).toEqual([{ type: "subscribed" }]);
    expect(await store.subscriptionsIn("11111111-1111-4111-8111-111111111111")).toEqual([
      {
        ...subscription("phone"),
        homeId: "11111111-1111-4111-8111-111111111111",
        device: "My phone",
      },
    ]);
  });

  test("an ear-only device, or one that has not joined, cannot subscribe", async () => {
    await join("kitchen", "alice", "ear", "Kitchen");
    await subscribe("kitchen", "kitchen");
    await hub.connect("new", "alice");
    await subscribe("new", "new");
    expect(received("kitchen", "error")).toEqual([
      { type: "error", error: "Join as a receiver first." },
    ]);
    expect(received("new", "error")).toEqual([
      { type: "error", error: "Join as a receiver first." },
    ]);
    expect(await store.subscriptionsIn("11111111-1111-4111-8111-111111111111")).toEqual([]);
  });
});

describe("pushing an alert", () => {
  test("goes to every subscribed receiver in the home, and no other home", async () => {
    await join("kitchen", "alice", "ear", "Kitchen");
    await join("phone", "alice", "receiver", "My phone");
    await join("partner", "alice", "receiver", "Partner's phone");
    await join("bobs-phone", "bob", "receiver", "Bob's phone");
    for (const name of ["phone", "partner", "bobs-phone"]) await subscribe(name, name);

    await say("kitchen", doorbell);

    const payload: PushPayload = {
      title: "Doorbell: Kitchen",
      alertId: "alert-1",
      at: "2026-12-18T10:00:00.000Z",
      vibrate: [200, 100, 200],
      ackUrl: ACK_URL,
    };
    expect(pushedTo("phone")).toEqual([payload]);
    expect(pushedTo("partner")).toEqual([payload]);
    expect(pushedTo("bobs-phone")).toEqual([]);
  });

  test("reaches a receiver whose page is closed", async () => {
    await join("kitchen", "alice", "ear", "Kitchen");
    await join("phone", "alice", "receiver", "My phone");
    await subscribe("phone", "phone");
    await hub.disconnect("phone");
    await say("kitchen", doorbell);
    expect(pushedTo("phone")).toHaveLength(1);
  });

  test("is not sent for a de-duplicated repeat", async () => {
    await join("kitchen", "alice", "ear", "Kitchen");
    await join("hall", "alice", "ear", "Hall");
    await join("phone", "alice", "receiver", "My phone");
    await subscribe("phone", "phone");
    await say("hall", doorbell);
    clock += 3_000;
    await say("kitchen", doorbell);
    expect(pushedTo("phone")).toHaveLength(1);
    clock += SAME_SOUND_WINDOW_MS;
    await say("kitchen", doorbell);
    expect(pushedTo("phone")).toHaveLength(2);
  });

  test("cooker mode pushes once at the target, not for every whistle", async () => {
    await join("kitchen", "alice", "ear", "Kitchen");
    await join("phone", "alice", "receiver", "My phone");
    await subscribe("phone", "phone");
    for (const n of [1, 2, 3])
      await say("kitchen", { type: "event", heard: { kind: "whistle", n, target: 3 } });
    expect(pushedTo("phone")).toEqual([]);
    await say("kitchen", { type: "event", heard: { kind: "cooker_done", target: 3 } });
    expect(pushedTo("phone").map((p) => p.title)).toEqual(["Cooker done: 3 whistles, Kitchen"]);
    expect(pushedTo("phone")[0]?.vibrate).toEqual([100, 100, 100, 100, 400]);
  });

  test("single-device mode: an ear that also alerts gets the push too", async () => {
    await join("phone", "alice", "both", "My phone");
    await subscribe("phone", "phone");
    await say("phone", doorbell);
    expect(pushedTo("phone").map((p) => p.title)).toEqual(["Doorbell: My phone"]);
  });

  test("an expired subscription (404 or 410) is removed", async () => {
    await join("kitchen", "alice", "ear", "Kitchen");
    await join("phone", "alice", "receiver", "My phone");
    await join("old", "alice", "receiver", "Old tablet");
    await subscribe("phone", "phone");
    await subscribe("old", "old");
    expired.add(subscription("old").endpoint);

    await say("kitchen", doorbell);
    expect(await store.getSubscription(subscription("old").endpoint)).toBeUndefined();
    expect(await store.getSubscription(subscription("phone").endpoint)).toBeDefined();
  });
});

describe("a test alert", () => {
  test("is pushed to this device only, is not stored, and is confirmed", async () => {
    await join("phone", "alice", "receiver", "My phone");
    await join("partner", "alice", "receiver", "Partner's phone");
    await subscribe("phone", "phone");
    await subscribe("partner", "partner");

    await say("phone", { type: "test", endpoint: subscription("phone").endpoint });

    expect(pushedTo("phone")).toEqual([
      {
        title: "Test alert: My phone",
        alertId: "test-alert-1",
        at: "2026-12-18T10:00:00.000Z",
        vibrate: [200, 100, 200],
        ackUrl: ACK_URL,
      },
    ]);
    expect(pushedTo("partner")).toEqual([]);
    expect(received("phone", "tested")).toEqual([{ type: "tested", pushed: true }]);
    expect(received("partner", "alert")).toEqual([]);
    expect(await store.recentAlerts("11111111-1111-4111-8111-111111111111", 20)).toEqual([]);
  });

  test("without alerts turned on, or with another home's subscription, nothing is pushed", async () => {
    await join("phone", "alice", "receiver", "My phone");
    await join("bobs-phone", "bob", "receiver", "Bob's phone");
    await subscribe("bobs-phone", "bobs-phone");
    await say("phone", { type: "test" });
    await say("phone", { type: "test", endpoint: subscription("bobs-phone").endpoint });
    expect(pushes).toEqual([]);
    expect(received("phone", "tested")).toEqual([
      { type: "tested", pushed: false },
      { type: "tested", pushed: false },
    ]);
  });

  test("an ear-only device cannot send one", async () => {
    await join("kitchen", "alice", "ear", "Kitchen");
    await say("kitchen", { type: "test" });
    expect(received("kitchen", "error")).toEqual([
      { type: "error", error: "Join as a receiver first." },
    ]);
  });
});

describe("acknowledging from the notification", () => {
  test("acknowledges as the subscribed device and tells everyone in the home", async () => {
    await join("kitchen", "alice", "ear", "Kitchen");
    await join("phone", "alice", "receiver", "My phone");
    await join("laptop", "alice", "receiver", "Laptop");
    await subscribe("phone", "phone");
    await hub.disconnect("phone");
    await say("kitchen", doorbell);

    clock += 4_000;
    expect(await hub.ackFromPush(subscription("phone").endpoint, "alert-1")).toBe(true);
    expect(received("laptop", "acked")).toEqual([
      {
        type: "acked",
        alertId: "alert-1",
        ack: { by: "My phone", at: "2026-12-18T10:00:04.000Z" },
      },
    ]);
  });

  test("an unknown subscription, or one from another home, cannot acknowledge", async () => {
    await join("kitchen", "alice", "ear", "Kitchen");
    await join("laptop", "alice", "receiver", "Laptop");
    await join("bobs-phone", "bob", "receiver", "Bob's phone");
    await subscribe("bobs-phone", "bobs-phone");
    await say("kitchen", doorbell);

    expect(await hub.ackFromPush("https://push.example/nobody", "alert-1")).toBe(false);
    expect(await hub.ackFromPush(subscription("bobs-phone").endpoint, "alert-1")).toBe(false);
    expect(received("laptop", "acked")).toEqual([]);
  });
});
