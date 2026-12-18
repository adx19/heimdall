import type { ClientMessage, Home, PushSubscriptionData, ServerMessage } from "@heimdall/shared";
import { afterEach, beforeEach, describe, expect, test, vi } from "vite-plus/test";
import { makeHub, MISSED_AFTER_MS, REPEAT_EVERY_MS, type Repeater } from "../src/hub.ts";
import type { HubStore } from "../src/hub-store.ts";
import { memoryHubStore } from "../src/memory-hub-store.ts";
import type { Notifier, PushPayload } from "../src/notifier.ts";
import { timerRepeater } from "../src/timer-repeater.ts";
import { memoryStore } from "./memory-store.ts";

// Alerts repeat until someone acknowledges them: the hub re-pushes every 15 s. Doorbell, baby
// crying and cooker give up after a minute and are marked missed; a smoke alarm never gives up.

const HOME = "11111111-1111-4111-8111-111111111111";
const T0 = Date.parse("2026-12-18T10:00:00.000Z");

function subscription(name: string): PushSubscriptionData {
  return {
    endpoint: `https://push.example/${name}`,
    keys: { p256dh: `p256dh-${name}`, auth: `auth-${name}` },
  };
}

let clock: number;
let sent: Map<string, ServerMessage[]>;
let pushes: { endpoint: string; payload: PushPayload }[];
let started: { homeId: string; alertId: string }[];
let store: HubStore;
let hub: ReturnType<typeof makeHub>;

beforeEach(async () => {
  clock = T0;
  sent = new Map();
  pushes = [];
  started = [];
  const homes = memoryStore();
  const home: Home = { homeId: HOME, name: "Flat", createdAt: "2026-12-17T10:00:00.000Z" };
  await homes.createHome("alice", home);
  store = memoryHubStore();
  const notifier: Notifier = {
    async send(sub, payload) {
      pushes.push({ endpoint: sub.endpoint, payload });
      return "sent";
    },
  };
  const repeater: Repeater = {
    async start(homeId, alertId) {
      started.push({ homeId, alertId });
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
    push: { notifier, ackUrl: "http://localhost:5190/push-ack" },
    repeater,
  });
});

async function say(connectionId: string, message: ClientMessage) {
  await hub.receive(connectionId, JSON.stringify(message));
}

async function join(connectionId: string, role: "ear" | "receiver" | "both", device: string) {
  await hub.connect(connectionId, "alice");
  await say(connectionId, { type: "join", role, device });
}

const received = (connectionId: string, type: ServerMessage["type"]) =>
  (sent.get(connectionId) ?? []).filter((m) => m.type === type);
const pushesFor = (alertId: string) => pushes.filter((p) => p.payload.alertId === alertId);

/** Moves the clock on by one repeat and runs it, as the repeater would. */
async function tick(alertId = "alert-1") {
  clock += REPEAT_EVERY_MS;
  return hub.repeat(HOME, alertId);
}

async function setUp(sound: "doorbell" | "smoke_alarm" | "baby_crying") {
  await join("kitchen", "ear", "Kitchen");
  await join("phone", "receiver", "My phone");
  await join("laptop", "receiver", "Laptop");
  await say("phone", { type: "subscribe", subscription: subscription("phone") });
  await say("kitchen", { type: "event", heard: { kind: "sound", sound } });
}

describe("repeating an alert until it is acknowledged", () => {
  test("each new alert starts repeating", async () => {
    await setUp("doorbell");
    expect(started).toEqual([{ homeId: HOME, alertId: "alert-1" }]);
  });

  test("a whistle count does not repeat, but cooker done does", async () => {
    await join("kitchen", "ear", "Kitchen");
    await say("kitchen", { type: "event", heard: { kind: "whistle", n: 1, target: 2 } });
    expect(started).toEqual([]);
    await say("kitchen", { type: "event", heard: { kind: "cooker_done", target: 2 } });
    expect(started).toEqual([{ homeId: HOME, alertId: "alert-1" }]);
  });

  test("every 15 s it pushes again with the same alert id, and open pages are alerted again", async () => {
    await setUp("doorbell");
    expect(await tick()).toBe("again");
    expect(await tick()).toBe("again");
    const titles = pushesFor("alert-1").map((p) => p.payload.title);
    expect(titles).toEqual(["Doorbell: Kitchen", "Doorbell: Kitchen", "Doorbell: Kitchen"]);
    expect(received("laptop", "alert")).toHaveLength(3);
  });

  test("stops once anyone acknowledges it", async () => {
    await setUp("doorbell");
    expect(await tick()).toBe("again");
    await say("laptop", { type: "ack", alertId: "alert-1" });
    expect(await tick()).toBe("stop");
    expect(pushesFor("alert-1")).toHaveLength(2);
  });

  test.each(["doorbell", "baby_crying"] as const)(
    "%s gives up after a minute and is marked missed for everyone",
    async (sound) => {
      await setUp(sound);
      for (let i = 1; i < MISSED_AFTER_MS / REPEAT_EVERY_MS; i++)
        expect(await tick()).toBe("again");
      expect(await tick()).toBe("stop");
      // Pushed at 0, 15, 30 and 45 s.
      expect(pushesFor("alert-1")).toHaveLength(4);
      for (const device of ["phone", "laptop"])
        expect(received(device, "missed")).toEqual([{ type: "missed", alertId: "alert-1" }]);
      expect((await store.getAlert(HOME, "alert-1"))?.missed).toBe(true);
      expect(await tick()).toBe("stop");
      expect(pushesFor("alert-1")).toHaveLength(4);
    },
  );

  test("cooker done gives up after a minute too", async () => {
    await join("kitchen", "ear", "Kitchen");
    await say("kitchen", { type: "event", heard: { kind: "cooker_done", target: 3 } });
    for (let i = 1; i < MISSED_AFTER_MS / REPEAT_EVERY_MS; i++) expect(await tick()).toBe("again");
    expect(await tick()).toBe("stop");
    expect((await store.getAlert(HOME, "alert-1"))?.missed).toBe(true);
  });

  test("a smoke alarm never gives up until acknowledged", async () => {
    await setUp("smoke_alarm");
    for (let i = 0; i < 40; i++) expect(await tick()).toBe("again"); // 10 minutes
    expect((await store.getAlert(HOME, "alert-1"))?.missed).toBeUndefined();
    expect(received("phone", "missed")).toEqual([]);
    await say("phone", { type: "ack", alertId: "alert-1" });
    expect(await tick()).toBe("stop");
    expect(pushesFor("alert-1")).toHaveLength(41);
  });

  test("a missed alert can still be acknowledged later", async () => {
    await setUp("doorbell");
    for (let i = 0; i < MISSED_AFTER_MS / REPEAT_EVERY_MS; i++) await tick();
    await say("laptop", { type: "ack", alertId: "alert-1" });
    const alert = await store.getAlert(HOME, "alert-1");
    expect(alert?.missed).toBe(true);
    expect(alert?.ack?.by).toBe("Laptop");
  });

  test("an unknown alert stops at once", async () => {
    expect(await hub.repeat(HOME, "nope")).toBe("stop");
  });
});

describe("the timer repeater (local hub)", () => {
  beforeEach(() => void vi.useFakeTimers());
  afterEach(() => void vi.useRealTimers());

  test("runs the repeat every interval until it says stop", async () => {
    const answers = ["again", "again", "stop"] as const;
    const calls: string[] = [];
    const repeater = timerRepeater(15_000, async (homeId, alertId) => {
      calls.push(`${homeId}/${alertId}`);
      return answers[calls.length - 1] ?? "stop";
    });
    await repeater.start("h", "a");
    expect(calls).toEqual([]);
    await vi.advanceTimersByTimeAsync(14_999);
    expect(calls).toHaveLength(0);
    await vi.advanceTimersByTimeAsync(1);
    expect(calls).toEqual(["h/a"]);
    await vi.advanceTimersByTimeAsync(60_000);
    expect(calls).toHaveLength(3);
  });

  test("keeps going after a failed repeat, so a smoke alarm is not dropped", async () => {
    let calls = 0;
    const repeater = timerRepeater(1_000, async () => {
      calls++;
      if (calls === 1) throw new Error("push service down");
      return calls < 3 ? "again" : "stop";
    });
    vi.spyOn(console, "error").mockImplementation(() => {});
    await repeater.start("h", "a");
    await vi.advanceTimersByTimeAsync(10_000);
    expect(calls).toBe(3);
  });
});
