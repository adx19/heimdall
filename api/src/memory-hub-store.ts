import type { Alert } from "@heimdall/shared";
import type { Connection, HubStore, StoredSubscription } from "./hub-store.ts";

/** HubStore kept in memory: for tests and the local hub. */
export function memoryHubStore(): HubStore {
  const connections = new Map<string, Connection>();
  const claims = new Map<string, number>();
  const alerts = new Map<string, Alert[]>();
  const subscriptions = new Map<string, StoredSubscription>();
  const alertsIn = (homeId: string) => alerts.get(homeId) ?? [];

  return {
    async putConnection(connection) {
      connections.set(connection.connectionId, { ...connection });
    },
    async getConnection(connectionId) {
      const found = connections.get(connectionId);
      return found && { ...found };
    },
    async deleteConnection(connectionId) {
      connections.delete(connectionId);
    },
    async connectionsIn(homeId) {
      return [...connections.values()].filter((c) => c.homeId === homeId).map((c) => ({ ...c }));
    },
    async claimAlert(homeId, key, atMs, windowMs) {
      const last = claims.get(`${homeId}/${key}`);
      if (last !== undefined && atMs - last < windowMs) return false;
      claims.set(`${homeId}/${key}`, atMs);
      return true;
    },
    async putAlert(homeId, alert) {
      alerts.set(homeId, [...alertsIn(homeId), structuredClone(alert)]);
    },
    async getAlert(homeId, alertId) {
      const found = alertsIn(homeId).find((a) => a.alertId === alertId);
      return found && structuredClone(found);
    },
    async setAck(homeId, alertId, ack) {
      const found = alertsIn(homeId).find((a) => a.alertId === alertId);
      if (!found || found.ack) return false;
      found.ack = { ...ack };
      return true;
    },
    async setMissed(homeId, alertId) {
      const found = alertsIn(homeId).find((a) => a.alertId === alertId);
      if (!found || found.ack || found.missed) return false;
      found.missed = true;
      return true;
    },
    async recentAlerts(homeId, limit) {
      return alertsIn(homeId)
        .slice(-limit)
        .reverse()
        .map((a) => structuredClone(a));
    },
    async putSubscription(subscription) {
      subscriptions.set(subscription.endpoint, structuredClone(subscription));
    },
    async getSubscription(endpoint) {
      const found = subscriptions.get(endpoint);
      return found && structuredClone(found);
    },
    async deleteSubscription(endpoint) {
      subscriptions.delete(endpoint);
    },
    async subscriptionsIn(homeId) {
      return [...subscriptions.values()]
        .filter((s) => s.homeId === homeId)
        .map((s) => structuredClone(s));
    },
  };
}
