import type { Ack, Alert, PushSubscriptionData, Role } from "@heimdall/shared";

/** A device's live connection. Role and device name are set when it joins. */
export type Connection = {
  connectionId: string;
  homeId: string;
  role: Role | null;
  device: string | null;
};

/** A receiver's push subscription. It outlives the connection, so alerts reach a closed page. */
export type StoredSubscription = PushSubscriptionData & { homeId: string; device: string };

/** Storage the hub needs, whatever runs it (DynamoDB when deployed, memory in tests and locally). */
export interface HubStore {
  putConnection(connection: Connection): Promise<void>;
  getConnection(connectionId: string): Promise<Connection | undefined>;
  deleteConnection(connectionId: string): Promise<void>;
  connectionsIn(homeId: string): Promise<Connection[]>;
  /** Claims an alert for `key` in a home at `atMs`. False if one was claimed there less than `windowMs` ago. */
  claimAlert(homeId: string, key: string, atMs: number, windowMs: number): Promise<boolean>;
  putAlert(homeId: string, alert: Alert): Promise<void>;
  getAlert(homeId: string, alertId: string): Promise<Alert | undefined>;
  /** Sets the acknowledgement if the alert has none yet. False if it already had one. */
  setAck(homeId: string, alertId: string, ack: Ack): Promise<boolean>;
  /** Marks the alert missed if it has no acknowledgement and is not missed yet. False otherwise. */
  setMissed(homeId: string, alertId: string): Promise<boolean>;
  /** The home's latest alerts, newest first. */
  recentAlerts(homeId: string, limit: number): Promise<Alert[]>;
  /** Saves a subscription by its endpoint, replacing any earlier one for the same endpoint. */
  putSubscription(subscription: StoredSubscription): Promise<void>;
  getSubscription(endpoint: string): Promise<StoredSubscription | undefined>;
  deleteSubscription(endpoint: string): Promise<void>;
  subscriptionsIn(homeId: string): Promise<StoredSubscription[]>;
}
