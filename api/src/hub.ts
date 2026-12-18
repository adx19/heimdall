import { ClientMessage, Role, type Alert, type ServerMessage } from "@heimdall/shared";
import type { HomeStore } from "./store.ts";
import type { Connection, HubStore } from "./hub-store.ts";

/** Two ears reporting the same sound in a home within this time give one alert. */
export const SAME_SOUND_WINDOW_MS = 15_000;
/** How many past alerts a receiver gets when it joins. */
export const HISTORY_SIZE = 20;

/** Sends a message to one connection. "gone" means the device is no longer connected. */
export type Send = (connectionId: string, message: ServerMessage) => Promise<"sent" | "gone">;

const RECEIVES: Role[] = ["receiver", "both"];
const HEARS: Role[] = ["ear", "both"];

/**
 * Routes ears' events to every receiver in the same home, and acknowledgements to everyone in it.
 * Knows nothing about how it is hosted: the caller passes in storage and a way to send.
 */
export function makeHub(deps: {
  homes: HomeStore;
  store: HubStore;
  send: Send;
  now: () => Date;
  newId: () => string;
}) {
  const { homes, store, send, now, newId } = deps;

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
      const { homeId } = connection;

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
          if (!connection.role || !connection.device || !HEARS.includes(connection.role))
            return reply(connectionId, { type: "error", error: "Join as an ear first." });
          const at = now();
          const { heard } = message;
          if (heard.kind === "whistle") {
            return sendTo(await joinedIn(homeId, RECEIVES), {
              type: "whistle",
              room: connection.device,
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
            room: connection.device,
            at: at.toISOString(),
            ack: null,
          };
          await store.putAlert(homeId, alert);
          return sendTo(await joinedIn(homeId, RECEIVES), { type: "alert", alert });
        }

        case "ack": {
          if (!connection.device)
            return reply(connectionId, { type: "error", error: "Join first." });
          const alert = await store.getAlert(homeId, message.alertId);
          if (!alert)
            return reply(connectionId, { type: "error", error: "That alert was not found." });
          if (alert.ack)
            return reply(connectionId, { type: "acked", alertId: alert.alertId, ack: alert.ack });
          const ack = { by: connection.device, at: now().toISOString() };
          if (!(await store.setAck(homeId, alert.alertId, ack))) {
            const current = await store.getAlert(homeId, alert.alertId);
            if (current?.ack)
              await reply(connectionId, {
                type: "acked",
                alertId: alert.alertId,
                ack: current.ack,
              });
            return;
          }
          return sendTo(await joinedIn(homeId, Role.options), {
            type: "acked",
            alertId: alert.alertId,
            ack,
          });
        }
      }
    },
  };
}
