import {
  ClientMessage,
  Role,
  alertTitle,
  vibrationFor,
  type Ack,
  type Alert,
  type ServerMessage,
} from "@heimdall/shared";
import type { Connection, HubStore } from "./hub-store.ts";
import type { Notifier } from "./notifier.ts";
import type { HomeStore } from "./store.ts";

/** Two ears reporting the same sound in a home within this time give one alert. */
export const SAME_SOUND_WINDOW_MS = 15_000;
/** How many past alerts a receiver gets when it joins. */
export const HISTORY_SIZE = 20;

/** Sends a message to one connection. "gone" means the device is no longer connected. */
export type Send = (connectionId: string, message: ServerMessage) => Promise<"sent" | "gone">;

const RECEIVES: Role[] = ["receiver", "both"];
const HEARS: Role[] = ["ear", "both"];

/**
 * Routes ears' events to every receiver in the same home (live, and as a push), and
 * acknowledgements to everyone in it. Knows nothing about how it is hosted: the caller passes in
 * storage, a way to send, and optionally a notifier for push.
 */
export function makeHub(deps: {
  homes: HomeStore;
  store: HubStore;
  send: Send;
  now: () => Date;
  newId: () => string;
  push?: { notifier: Notifier; ackUrl: string };
}) {
  const { homes, store, send, now, newId, push } = deps;

  async function sendTo(connections: Connection[], message: ServerMessage) {
    await Promise.all(
      connections.map(async (c) => {
        if ((await send(c.connectionId, message)) === "gone")
          await store.deleteConnection(c.connectionId);
      }),
    );
  }

  async function reply(connectionId: string, message: ServerMessage) {
    if ((await send(connectionId, message)) === "gone") await store.deleteConnection(connectionId);
  }

  async function joinedIn(homeId: string, roles: Role[]) {
    return (await store.connectionsIn(homeId)).filter((c) => c.role && roles.includes(c.role));
  }

  async function pushAlert(homeId: string, alert: Alert) {
    if (!push) return;
    const payload = {
      title: alertTitle(alert.heard, alert.room),
      alertId: alert.alertId,
      at: alert.at,
      vibrate: [...vibrationFor(alert.heard)],
      ackUrl: push.ackUrl,
    };
    await Promise.all(
      (await store.subscriptionsIn(homeId)).map(async (subscription) => {
        const result = await push.notifier.send(
          { endpoint: subscription.endpoint, keys: subscription.keys },
          payload,
        );
        if (result === "expired") await store.deleteSubscription(subscription.endpoint);
      }),
    );
  }

  /** Records the first acknowledgement of an alert and tells everyone in the home. */
  async function acknowledge(
    homeId: string,
    alertId: string,
    by: string,
  ): Promise<
    { result: "acked"; ack: Ack } | { result: "already"; ack: Ack } | { result: "missing" }
  > {
    const alert = await store.getAlert(homeId, alertId);
    if (!alert) return { result: "missing" };
    if (alert.ack) return { result: "already", ack: alert.ack };
    const ack = { by, at: now().toISOString() };
    if (!(await store.setAck(homeId, alertId, ack))) {
      const current = await store.getAlert(homeId, alertId);
      return current?.ack ? { result: "already", ack: current.ack } : { result: "missing" };
    }
    await sendTo(await joinedIn(homeId, Role.options), { type: "acked", alertId, ack });
    return { result: "acked", ack };
  }

  return {
    async connect(
      connectionId: string,
      userId: string,
    ): Promise<{ ok: true } | { ok: false; error: string }> {
      const home = await homes.getHomeOf(userId);
      if (!home) return { ok: false, error: "Create your home first." };
      await store.putConnection({ connectionId, homeId: home.homeId, role: null, device: null });
      return { ok: true };
    },

    async disconnect(connectionId: string) {
      await store.deleteConnection(connectionId);
    },

    /** "Got it" on a notification: the subscription's endpoint identifies the device and home. */
    async ackFromPush(endpoint: string, alertId: string): Promise<boolean> {
      const subscription = await store.getSubscription(endpoint);
      if (!subscription) return false;
      const done = await acknowledge(subscription.homeId, alertId, subscription.device);
      return done.result !== "missing";
    },

    async receive(connectionId: string, raw: string) {
      const connection = await store.getConnection(connectionId);
      if (!connection) return;
      let json: unknown;
      try {
        json = JSON.parse(raw);
      } catch {
        json = undefined;
      }
      const parsed = ClientMessage.safeParse(json);
      if (!parsed.success)
        return reply(connectionId, { type: "error", error: "That message was not understood." });
      const message = parsed.data;
      const { homeId, role, device } = connection;

      switch (message.type) {
        case "join": {
          await store.putConnection({ ...connection, role: message.role, device: message.device });
          await reply(connectionId, { type: "joined", role: message.role, device: message.device });
          if (RECEIVES.includes(message.role))
            await reply(connectionId, {
              type: "history",
              alerts: await store.recentAlerts(homeId, HISTORY_SIZE),
            });
          return;
        }

        case "event": {
          if (!role || !device || !HEARS.includes(role))
            return reply(connectionId, { type: "error", error: "Join as an ear first." });
          const at = now();
          const { heard } = message;
          if (heard.kind === "whistle") {
            return sendTo(await joinedIn(homeId, RECEIVES), {
              type: "whistle",
              room: device,
              n: heard.n,
              target: heard.target,
              at: at.toISOString(),
            });
          }
          if (heard.kind === "sound") {
            const fresh = await store.claimAlert(
              homeId,
              heard.sound,
              at.getTime(),
              SAME_SOUND_WINDOW_MS,
            );
            if (!fresh) return;
          }
          const alert: Alert = {
            alertId: newId(),
            heard,
            room: device,
            at: at.toISOString(),
            ack: null,
          };
          await store.putAlert(homeId, alert);
          await sendTo(await joinedIn(homeId, RECEIVES), { type: "alert", alert });
          return pushAlert(homeId, alert);
        }

        case "ack": {
          if (!device) return reply(connectionId, { type: "error", error: "Join first." });
          const done = await acknowledge(homeId, message.alertId, device);
          if (done.result === "missing")
            return reply(connectionId, { type: "error", error: "That alert was not found." });
          if (done.result === "already")
            return reply(connectionId, { type: "acked", alertId: message.alertId, ack: done.ack });
          return;
        }

        case "subscribe": {
          if (!role || !device || !RECEIVES.includes(role))
            return reply(connectionId, { type: "error", error: "Join as a receiver first." });
          await store.putSubscription({ ...message.subscription, homeId, device });
          return reply(connectionId, { type: "subscribed" });
        }
      }
    },
  };
}
