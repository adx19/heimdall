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
import { CheckIcon, CookerIcon, MissedIcon, soundOf } from "./icons.tsx";
import { timeOfDay } from "./labels.ts";
import { existingSubscription, pushSupported, readVapidKey, subscribeToPush } from "./push.ts";

function vibrate(what: AlertWhat) {
  if ("vibrate" in navigator) navigator.vibrate([...vibrationFor(what)]);
}

const RECEIVES: Role[] = ["receiver", "both"];
const TEST_ALERT: AlertWhat = { kind: "sound", sound: "doorbell" };

type WhistleCount = { room: string; n: number; target: number };

/** What fills the screen: a real alert, or this device's own test alert. */
export type Incoming = { alert: Alert; test: boolean };

/** This device's place in the home: joins the hub while `join` is set, and keeps its alerts. */
export function useHub(join: { role: Role; device: string } | null) {
  const url = readHubUrl();
  const [status, setStatus] = useState<HubStatus | "off">("off");
  const [error, setError] = useState("");
  const [alerts, setAlerts] = useState<Alert[]>([]);
  const [whistle, setWhistle] = useState<WhistleCount | null>(null);
  const [flashes, setFlashes] = useState(0);
  const [pushOn, setPushOn] = useState(false);
  const [tested, setTested] = useState<boolean | null>(null);
  const [testAlert, setTestAlert] = useState<Alert | null>(null);
  // Alerts that arrived while this page was open: these take over the screen even once missed.
  const [live, setLive] = useState<ReadonlySet<string>>(new Set());
  const [dismissed, setDismissed] = useState<ReadonlySet<string>>(new Set());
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
              // A new alert, or a repeat of one nobody has acknowledged yet.
              setAlerts((old) => [m.alert, ...old.filter((a) => a.alertId !== m.alert.alertId)]);
              setLive((old) => new Set(old).add(m.alert.alertId));
              setFlashes((n) => n + 1);
              return vibrate(m.alert.heard);
            case "acked":
              return setAlerts((old) =>
                old.map((a) => (a.alertId === m.alertId ? { ...a, ack: m.ack } : a)),
              );
            case "missed":
              return setAlerts((old) =>
                old.map((a) => (a.alertId === m.alertId ? { ...a, missed: true } : a)),
              );
            case "whistle":
              return setWhistle({ room: m.room, n: m.n, target: m.target });
            case "tested":
              return setTested(m.pushed);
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

  const send = (message: ClientMessage) => connection.current?.send(message);

  const waiting = alerts.find(
    (a) => !a.ack && !dismissed.has(a.alertId) && (!a.missed || live.has(a.alertId)),
  );
  const incoming: Incoming | null = testAlert
    ? { alert: testAlert, test: true }
    : waiting
      ? { alert: waiting, test: false }
      : null;

  return {
    configured: url !== null,
    status,
    error,
    alerts,
    whistle,
    flashes,
    pushOn,
    tested,
    incoming,
    send,
    acknowledge(alertId: string) {
      setDismissed((old) => new Set(old).add(alertId));
      send({ type: "ack", alertId });
    },
    /** Alerts this device only: on screen now, and as a push if alerts are on. */
    async sendTest() {
      setTested(null);
      setTestAlert({
        alertId: "test",
        heard: TEST_ALERT,
        room: device ?? "This device",
        at: new Date().toISOString(),
        ack: null,
      });
      setFlashes((n) => n + 1);
      vibrate(TEST_ALERT);
      const subscription = await existingSubscription();
      send({ type: "test", ...(subscription && { endpoint: subscription.endpoint }) });
    },
    closeTest: () => setTestAlert(null),
  };
}

export type Hub = ReturnType<typeof useHub>;

const STATUS_TEXT: Record<HubStatus | "off", string> = {
  off: "Not connected.",
  connecting: "Connecting…",
  connected: "Connected to your home.",
  reconnecting: "Connection lost. Reconnecting…",
  closed: "Not connected.",
};

export function HubStatusLine({ hub }: { hub: Hub }) {
  return (
    <>
      <p className="status" data-state={hub.status} aria-live="polite">
        {STATUS_TEXT[hub.status]}
      </p>
      {hub.error && (
        <p className="error" role="alert">
          {hub.error}
        </p>
      )}
    </>
  );
}

/**
 * An alert that nobody has acknowledged fills the screen in its sound's colour, flashing on
 * arrival and on every repeat, until someone taps Got it.
 */
export function Takeover({ hub }: { hub: Hub }) {
  const button = useRef<HTMLButtonElement>(null);
  const incoming = hub.incoming;
  const alertId = incoming?.alert.alertId;

  useEffect(() => {
    if (alertId) button.current?.focus();
  }, [alertId]);

  if (!incoming) return null;
  const { alert, test } = incoming;
  const { Icon, className } = soundOf(alert.heard);
  const label = test ? "Test alert" : alertLabel(alert.heard);

  return (
    <div
      className={`takeover ${className}`}
      role="alertdialog"
      aria-modal="true"
      aria-labelledby="takeover-title"
      aria-describedby="takeover-details"
    >
      <div key={hub.flashes} className="takeover-flash" aria-hidden="true" />
      <div className="takeover-body">
        <Icon />
        <h2 id="takeover-title">{label}</h2>
        <div id="takeover-details">
          <p className="where">{alert.room}</p>
          <p className="when">
            {alert.missed ? "Missed. " : ""}Heard at {timeOfDay(alert.at)}
          </p>
          {test && (
            <p className="when">
              {hub.tested === true && "Sent to this device as a notification too."}
              {hub.tested === false && "No notification sent: turn on alerts first."}
            </p>
          )}
        </div>
      </div>
      <button
        ref={button}
        type="button"
        onClick={() => (test ? hub.closeTest() : hub.acknowledge(alert.alertId))}
      >
        Got it
      </button>
    </div>
  );
}

export function WhistleCountLine({ hub }: { hub: Hub }) {
  if (!hub.whistle) return null;
  return (
    <p className="whistle-count sound-cooker" aria-live="polite">
      <CookerIcon className="icon" />
      {hub.whistle.room}: whistle {hub.whistle.n} of {hub.whistle.target}
    </p>
  );
}

export function History({ hub }: { hub: Hub }) {
  return (
    <section className="page" aria-labelledby="history-title">
      <h3 id="history-title">History</h3>
      {hub.alerts.length === 0 ? (
        <p className="note">No alerts yet.</p>
      ) : (
        <ol className="history" aria-label="Alerts" aria-live="polite">
          {hub.alerts.map((a) => {
            const { Icon, className } = soundOf(a.heard);
            return (
              <li key={a.alertId} className={className}>
                <span className="sound-tile">
                  <Icon />
                </span>
                <div>
                  <p className="what">{alertLabel(a.heard)}</p>
                  <p className="meta">
                    {a.room}, {timeOfDay(a.at)}
                  </p>
                </div>
                <div className="row">
                  {a.missed && (
                    <span className="badge badge-missed">
                      <MissedIcon />
                      Missed
                    </span>
                  )}
                  {a.ack ? (
                    <span className="badge badge-acked">
                      <CheckIcon />
                      Acknowledged by {a.ack.by} at {timeOfDay(a.ack.at)}
                    </span>
                  ) : (
                    <button
                      type="button"
                      className="secondary"
                      onClick={() => hub.acknowledge(a.alertId)}
                    >
                      Got it
                    </button>
                  )}
                </div>
              </li>
            );
          })}
        </ol>
      )}
    </section>
  );
}

/** Turns on alerts that arrive while this page is closed. Asks for permission only after a tap. */
export function PushSwitch({ hub }: { hub: Hub }) {
  const key = readVapidKey();
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState("");

  if (!pushSupported())
    return <p className="note">This browser cannot alert you while the page is closed.</p>;
  if (!key) return <p className="note">Alerts while the page is closed are not set up yet.</p>;
  if (hub.pushOn)
    return (
      <p className="status" data-state="connected">
        Alerts are on for this device, even when this page is closed.
      </p>
    );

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
