import {
  alertLabel,
  vibrationFor,
  type Alert,
  type AlertWhat,
  type ClientMessage,
  type Role,
} from "@heimdall/shared";
import { useEffect, useRef, useState } from "react";
import { openHub, readHubUrl, type HubConnection, type HubStatus } from "./hub.ts";
import { timeOfDay } from "./labels.ts";

function vibrate(what: AlertWhat) {
  if ("vibrate" in navigator) navigator.vibrate([...vibrationFor(what)]);
}

type WhistleCount = { room: string; n: number; target: number };

/** This device's place in the home: joins the hub while `join` is set, and keeps its alerts. */
export function useHub(join: { role: Role; device: string } | null) {
  const url = readHubUrl();
  const [status, setStatus] = useState<HubStatus | "off">("off");
  const [error, setError] = useState("");
  const [alerts, setAlerts] = useState<Alert[]>([]);
  const [whistle, setWhistle] = useState<WhistleCount | null>(null);
  const [flashes, setFlashes] = useState(0);
  const connection = useRef<HubConnection | null>(null);
  const role = join?.role;
  const device = join?.device;

  useEffect(() => {
    if (!url || !role || !device) return;
    setError("");
    const opened = openHub(
      url,
      { type: "join", role, device },
      {
        status(next, problem) {
          setStatus(next);
          if (problem) setError(problem);
        },
        message(m) {
          switch (m.type) {
            case "history":
              return setAlerts(m.alerts);
            case "alert":
              setAlerts((old) => [m.alert, ...old.filter((a) => a.alertId !== m.alert.alertId)]);
              setFlashes((n) => n + 1);
              return vibrate(m.alert.heard);
            case "acked":
              return setAlerts((old) =>
                old.map((a) => (a.alertId === m.alertId ? { ...a, ack: m.ack } : a)),
              );
            case "whistle":
              return setWhistle({ room: m.room, n: m.n, target: m.target });
            case "error":
              return setError(m.error);
          }
        },
      },
    );
    connection.current = opened;
    return () => {
      opened.close();
      connection.current = null;
      setStatus("off");
    };
  }, [url, role, device]);

  return {
    configured: url !== null,
    status,
    error,
    alerts,
    whistle,
    flashes,
    send: (message: ClientMessage) => connection.current?.send(message),
  };
}

const STATUS_TEXT: Record<HubStatus | "off", string> = {
  off: "Not connected.",
  connecting: "Connecting…",
  connected: "Connected to your home.",
  reconnecting: "Connection lost. Reconnecting…",
  closed: "Not connected.",
};

export function HubStatusLine({ hub }: { hub: ReturnType<typeof useHub> }) {
  return (
    <>
      <p aria-live="polite">{STATUS_TEXT[hub.status]}</p>
      {hub.error && (
        <p className="error" role="alert">
          {hub.error}
        </p>
      )}
    </>
  );
}

/** Flashes the screen once per new alert. */
export function Flash({ count }: { count: number }) {
  return count > 0 ? <div key={count} className="flash" aria-hidden="true" /> : null;
}

export function Alerts({ hub }: { hub: ReturnType<typeof useHub> }) {
  return (
    <>
      {hub.whistle && (
        <p aria-live="polite">
          {hub.whistle.room}: whistle {hub.whistle.n} of {hub.whistle.target}
        </p>
      )}
      <h3>Alerts</h3>
      {hub.alerts.length === 0 ? (
        <p>No alerts yet.</p>
      ) : (
        <ol aria-label="Alerts" aria-live="polite">
          {hub.alerts.map((a) => (
            <li key={a.alertId}>
              <strong>{alertLabel(a.heard)}</strong> in {a.room} at {timeOfDay(a.at)}.{" "}
              {a.ack ? (
                <span>
                  Acknowledged by {a.ack.by} at {timeOfDay(a.ack.at)}.
                </span>
              ) : (
                <button type="button" onClick={() => hub.send({ type: "ack", alertId: a.alertId })}>
                  Acknowledge
                </button>
              )}
            </li>
          ))}
        </ol>
      )}
    </>
  );
}
