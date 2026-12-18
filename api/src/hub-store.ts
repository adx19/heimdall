import type { Ack, Alert, Role } from "@heimdall/shared";

/** A device's live connection. Role and device name are set when it joins. */
export type Connection = {
  connectionId: string;
  homeId: string;
  role: Role | null;
  device: string | null;
};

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
  /** The home's latest alerts, newest first. */
  recentAlerts(homeId: string, limit: number): Promise<Alert[]>;
}
