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
import { existingSubscription, pushSupported, readVapidKey, subscribeToPush } from "./push.ts";

function vibrate(what: AlertWhat) {
  if ("vibrate" in navigator) navigator.vibrate([...vibrationFor(what)]);
}

const RECEIVES: Role[] = ["receiver", "both"];

type WhistleCount = { room: string; n: number; target: number };

/** This device's place in the home: joins the hub while `join` is set, and keeps its alerts. */
export function useHub(join: { role: Role; device: string } | null) {
  const url = readHubUrl();
  const [status, setStatus] = useState<HubStatus | "off">("off");
  const [error, setError] = useState("");
  const [alerts, setAlerts] = useState<Alert[]>([]);
  const [whistle, setWhistle] = useState<WhistleCount | null>(null);
  const [flashes, setFlashes] = useState(0);
  const [pushOn, setPushOn] = useState(false);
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
            case "joined":
              // Alerts turned on earlier: register the subscription again (the hub may have restarted).
              if (RECEIVES.includes(m.role))
                void existingSubscription().then((subscription) => {
                  if (subscription) opened.send({ type: "subscribe", subscription });
                });
              return;
            case "subscribed":
              return setPushOn(true);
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
      setPushOn(false);
    };
  }, [url, role, device]);

  return {
    configured: url !== null,
    status,
    error,
    alerts,
    whistle,
    flashes,
    pushOn,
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

/** Turns on alerts that arrive while this page is closed. Asks for permission only after a tap. */
export function PushSwitch({ hub }: { hub: ReturnType<typeof useHub> }) {
  const key = readVapidKey();
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState("");

  if (!pushSupported()) return <p>This browser cannot alert you while the page is closed.</p>;
  if (!key) return <p>Alerts while the page is closed are not configured yet.</p>;
  if (hub.pushOn) return <p>Alerts are on for this device, even when this page is closed.</p>;

  async function turnOn(publicKey: string) {
    setBusy(true);
    setProblem("");
    try {
      if ((await Notification.requestPermission()) !== "granted") {
        setProblem(
          "Notifications are blocked. Allow them in this site's settings, then try again.",
        );
        return;
      }
      hub.send({ type: "subscribe", subscription: await subscribeToPush(publicKey) });
    } catch (error) {
      setProblem(error instanceof Error ? error.message : "Could not turn on alerts.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <button
        type="button"
        disabled={busy || hub.status !== "connected"}
        onClick={() => void turnOn(key)}
      >
        Turn on alerts
      </button>
      {problem && (
        <p className="error" role="alert">
          {problem}
        </p>
      )}
    </>
  );
}
