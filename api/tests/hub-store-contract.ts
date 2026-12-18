import type { Alert } from "@heimdall/shared";
import { beforeEach, describe, expect, test } from "vite-plus/test";
import type { HubStore, StoredSubscription } from "../src/hub-store.ts";

const HOME_A = "11111111-1111-4111-8111-111111111111";
const HOME_B = "22222222-2222-4222-8222-222222222222";
const T0 = Date.parse("2026-12-18T10:00:00.000Z");

function alert(alertId: string, minutes: number): Alert {
  return {
    alertId,
    heard: { kind: "sound", sound: "doorbell" },
    room: "Kitchen",
    at: new Date(T0 + minutes * 60_000).toISOString(),
    ack: null,
  };
}

function subscription(endpoint: string, homeId: string, device = "Phone"): StoredSubscription {
  return { endpoint, keys: { p256dh: `p256-${device}`, auth: `auth-${device}` }, homeId, device };
}

/** What every HubStore must do, whatever keeps the data. `makeStore` gives an empty store. */
export function hubStoreContract(name: string, makeStore: () => Promise<HubStore>) {
  describe(`${name} hub store`, () => {
    let store: HubStore;
    beforeEach(async () => {
      store = await makeStore();
    });

    describe("connections", () => {
      test("a saved connection reads back, and unknown ones are undefined", async () => {
        await store.putConnection({ connectionId: "c1", homeId: HOME_A, role: null, device: null });
        expect(await store.getConnection("c1")).toEqual({
          connectionId: "c1",
          homeId: HOME_A,
          role: null,
          device: null,
        });
        expect(await store.getConnection("nope")).toBeUndefined();
      });

      test("saving again replaces it (joining sets role and device)", async () => {
        await store.putConnection({ connectionId: "c1", homeId: HOME_A, role: null, device: null });
        await store.putConnection({
          connectionId: "c1",
          homeId: HOME_A,
          role: "receiver",
          device: "Phone",
        });
        expect(await store.getConnection("c1")).toEqual({
          connectionId: "c1",
          homeId: HOME_A,
          role: "receiver",
          device: "Phone",
        });
        expect(await store.connectionsIn(HOME_A)).toHaveLength(1);
      });

      test("connectionsIn gives only that home's connections", async () => {
        await store.putConnection({ connectionId: "a1", homeId: HOME_A, role: "ear", device: "K" });
        await store.putConnection({ connectionId: "a2", homeId: HOME_A, role: null, device: null });
        await store.putConnection({ connectionId: "b1", homeId: HOME_B, role: "ear", device: "K" });
        const ids = (await store.connectionsIn(HOME_A)).map((c) => c.connectionId).sort();
        expect(ids).toEqual(["a1", "a2"]);
        expect(await store.connectionsIn("33333333-3333-4333-8333-333333333333")).toEqual([]);
      });

      test("a deleted connection is gone everywhere; deleting an unknown one is fine", async () => {
        await store.putConnection({ connectionId: "a1", homeId: HOME_A, role: "ear", device: "K" });
        await store.deleteConnection("a1");
        await store.deleteConnection("never-there");
        expect(await store.getConnection("a1")).toBeUndefined();
        expect(await store.connectionsIn(HOME_A)).toEqual([]);
      });
    });

    describe("claims", () => {
      test("the first claim wins and repeats inside the window lose", async () => {
        expect(await store.claimAlert(HOME_A, "doorbell", T0, 15_000)).toBe(true);
        expect(await store.claimAlert(HOME_A, "doorbell", T0 + 14_999, 15_000)).toBe(false);
      });

      test("a claim is free again once the window has passed", async () => {
        expect(await store.claimAlert(HOME_A, "doorbell", T0, 15_000)).toBe(true);
        expect(await store.claimAlert(HOME_A, "doorbell", T0 + 15_000, 15_000)).toBe(true);
        expect(await store.claimAlert(HOME_A, "doorbell", T0 + 20_000, 15_000)).toBe(false);
      });

      test("a lost claim does not move the window", async () => {
        await store.claimAlert(HOME_A, "doorbell", T0, 15_000);
        await store.claimAlert(HOME_A, "doorbell", T0 + 10_000, 15_000);
        expect(await store.claimAlert(HOME_A, "doorbell", T0 + 15_000, 15_000)).toBe(true);
      });

      test("other sounds and other homes claim on their own", async () => {
        expect(await store.claimAlert(HOME_A, "doorbell", T0, 15_000)).toBe(true);
        expect(await store.claimAlert(HOME_A, "smoke_alarm", T0, 15_000)).toBe(true);
        expect(await store.claimAlert(HOME_B, "doorbell", T0, 15_000)).toBe(true);
      });
    });

    describe("alerts", () => {
      test("a saved alert reads back in its own home only", async () => {
        await store.putAlert(HOME_A, alert("a1", 0));
        expect(await store.getAlert(HOME_A, "a1")).toEqual(alert("a1", 0));
        expect(await store.getAlert(HOME_B, "a1")).toBeUndefined();
        expect(await store.getAlert(HOME_A, "nope")).toBeUndefined();
      });

      test("the first acknowledgement is kept and later ones are refused", async () => {
        await store.putAlert(HOME_A, alert("a1", 0));
        const first = { by: "Phone", at: "2026-12-18T10:00:05.000Z" };
        expect(await store.setAck(HOME_A, "a1", first)).toBe(true);
        expect(await store.setAck(HOME_A, "a1", { by: "Tablet", at: first.at })).toBe(false);
        expect((await store.getAlert(HOME_A, "a1"))?.ack).toEqual(first);
      });

      test("acknowledging an unknown alert, or one in another home, is refused", async () => {
        await store.putAlert(HOME_A, alert("a1", 0));
        const ack = { by: "Phone", at: "2026-12-18T10:00:05.000Z" };
        expect(await store.setAck(HOME_A, "nope", ack)).toBe(false);
        expect(await store.setAck(HOME_B, "a1", ack)).toBe(false);
        expect(await store.getAlert(HOME_B, "nope")).toBeUndefined();
      });

      test("recent alerts come newest first, limited, from that home only", async () => {
        for (let i = 1; i <= 5; i++) await store.putAlert(HOME_A, alert(`a${i}`, i));
        await store.putAlert(HOME_B, alert("b1", 9));
        await store.setAck(HOME_A, "a4", { by: "Phone", at: "2026-12-18T10:05:00.000Z" });
        const recent = await store.recentAlerts(HOME_A, 3);
        expect(recent.map((a) => a.alertId)).toEqual(["a5", "a4", "a3"]);
        expect(recent[1]?.ack).toEqual({ by: "Phone", at: "2026-12-18T10:05:00.000Z" });
        expect(await store.recentAlerts("33333333-3333-4333-8333-333333333333", 20)).toEqual([]);
      });

      test("an unacknowledged alert can be marked missed once, and it shows in recent alerts", async () => {
        await store.putAlert(HOME_A, alert("a1", 0));
        expect(await store.setMissed(HOME_A, "a1")).toBe(true);
        expect(await store.setMissed(HOME_A, "a1")).toBe(false);
        expect((await store.getAlert(HOME_A, "a1"))?.missed).toBe(true);
        expect((await store.recentAlerts(HOME_A, 1))[0]?.missed).toBe(true);
      });

      test("an acknowledged, unknown or other home's alert is not marked missed", async () => {
        await store.putAlert(HOME_A, alert("a1", 0));
        await store.setAck(HOME_A, "a1", { by: "Phone", at: "2026-12-18T10:00:05.000Z" });
        expect(await store.setMissed(HOME_A, "a1")).toBe(false);
        expect(await store.setMissed(HOME_A, "nope")).toBe(false);
        await store.putAlert(HOME_A, alert("a2", 1));
        expect(await store.setMissed(HOME_B, "a2")).toBe(false);
        expect((await store.getAlert(HOME_A, "a1"))?.missed).toBeUndefined();
        expect((await store.getAlert(HOME_A, "a2"))?.missed).toBeUndefined();
      });

      test("a missed alert can still be acknowledged", async () => {
        await store.putAlert(HOME_A, alert("a1", 0));
        await store.setMissed(HOME_A, "a1");
        const ack = { by: "Phone", at: "2026-12-18T10:02:00.000Z" };
        expect(await store.setAck(HOME_A, "a1", ack)).toBe(true);
        expect(await store.getAlert(HOME_A, "a1")).toEqual({
          ...alert("a1", 0),
          missed: true,
          ack,
        });
      });
    });

    describe("push subscriptions", () => {
      const endpoint = "https://push.example.com/send/abc";

      test("a saved subscription reads back by endpoint and by home", async () => {
        await store.putSubscription(subscription(endpoint, HOME_A));
        await store.putSubscription(subscription("https://push.example.com/send/b", HOME_B));
        expect(await store.getSubscription(endpoint)).toEqual(subscription(endpoint, HOME_A));
        expect(await store.subscriptionsIn(HOME_A)).toEqual([subscription(endpoint, HOME_A)]);
        expect(await store.getSubscription("https://push.example.com/none")).toBeUndefined();
      });

      test("saving the same endpoint again replaces it, even in another home", async () => {
        await store.putSubscription(subscription(endpoint, HOME_A, "Phone"));
        await store.putSubscription(subscription(endpoint, HOME_B, "Tablet"));
        expect(await store.getSubscription(endpoint)).toEqual(
          subscription(endpoint, HOME_B, "Tablet"),
        );
        expect(await store.subscriptionsIn(HOME_A)).toEqual([]);
        expect(await store.subscriptionsIn(HOME_B)).toEqual([
          subscription(endpoint, HOME_B, "Tablet"),
        ]);
      });

      test("a deleted subscription is gone everywhere; deleting an unknown one is fine", async () => {
        await store.putSubscription(subscription(endpoint, HOME_A));
        await store.deleteSubscription(endpoint);
        await store.deleteSubscription("https://push.example.com/none");
        expect(await store.getSubscription(endpoint)).toBeUndefined();
        expect(await store.subscriptionsIn(HOME_A)).toEqual([]);
      });

      test("the longest endpoint the messages allow (2000 characters) is stored", async () => {
        const long = `https://push.example.com/${"x".repeat(2000 - 25)}`;
        expect(long).toHaveLength(2000);
        await store.putSubscription(subscription(long, HOME_A));
        expect(await store.getSubscription(long)).toEqual(subscription(long, HOME_A));
        expect(await store.subscriptionsIn(HOME_A)).toHaveLength(1);
      });
    });
  });
}
