import {
  DEVICE_NAME_MAX,
  HEIMDALL_SOUNDS,
  SOUND_LABELS,
  createEar,
  heardFrom,
  type EarEvent,
  type Frame,
} from "@heimdall/shared";
import { useEffect, useRef, useState } from "react";
import { startListening, type Listener } from "./listen.ts";
import { Alerts, Flash, HubStatusLine, PushSwitch, useHub } from "./receiving.tsx";

type LoggedEvent = EarEvent & { at: Date };

declare global {
  interface Window {
    /** Recorded in development only, for the clip tests. */
    heimdallTrace?: { frames: Frame[]; events: EarEvent[]; top: string[][] };
  }
}

function describe(event: EarEvent): string {
  switch (event.type) {
    case "sound":
      return SOUND_LABELS[event.sound];
    case "whistle":
      return `Whistle ${event.n} of ${event.target}`;
    case "target_reached":
      return `Target reached: ${event.target} whistles`;
  }
}

export function EarPage() {
  const [status, setStatus] = useState<"idle" | "starting" | "listening">("idle");
  const [error, setError] = useState("");
  const [target, setTarget] = useState(3);
  const [scores, setScores] = useState<Frame["scores"] | null>(null);
  const [events, setEvents] = useState<LoggedEvent[]>([]);
  const [whistles, setWhistles] = useState(0);
  const [room, setRoom] = useState("Kitchen");
  const [alertHere, setAlertHere] = useState(false);
  const listener = useRef<Listener | null>(null);
  const roomName = room.trim();
  const hub = useHub(
    status !== "idle" && roomName ? { role: alertHere ? "both" : "ear", device: roomName } : null,
  );

  useEffect(() => () => void listener.current?.stop(), []);

  async function start() {
    setError("");
    setStatus("starting");
    setEvents([]);
    setWhistles(0);
    const ear = createEar({ whistleTarget: target });
    const trace = { frames: [] as Frame[], events: [] as EarEvent[], top: [] as string[][] };
    if (import.meta.env.DEV) window.heimdallTrace = trace;
    try {
      listener.current = await startListening((frame, top) => {
        const found = ear.push(frame);
        trace.frames.push(frame);
        trace.top.push(top);
        trace.events.push(...found);
        setScores(frame.scores);
        if (found.length === 0) return;
        const at = new Date();
        setEvents((old) => [...found.map((e) => ({ ...e, at })), ...old]);
        for (const e of found) {
          if (e.type === "whistle") setWhistles(e.n);
          const heard = heardFrom(e);
          if (heard) hub.send({ type: "event", heard });
        }
      });
      setStatus("listening");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not start listening.");
      setStatus("idle");
    }
  }

  async function stop() {
    await listener.current?.stop();
    listener.current = null;
    setStatus("idle");
  }

  return (
    <section>
      <h2>Ear</h2>
      <Flash count={hub.flashes} />
      <p>Sounds are recognised on this device. Audio never leaves it.</p>
      {hub.configured ? (
        <>
          <label>
            Room
            <input
              name="room"
              value={room}
              maxLength={DEVICE_NAME_MAX}
              disabled={status !== "idle"}
              onChange={(e) => setRoom(e.target.value)}
            />
          </label>
          <label>
            <span>
              <input
                type="checkbox"
                name="alertHere"
                checked={alertHere}
                disabled={status !== "idle"}
                onChange={(e) => setAlertHere(e.target.checked)}
              />{" "}
              Also alert on this device (single-device mode)
            </span>
          </label>
        </>
      ) : (
        <p>Alerts stay on this device: no home connection is set up yet.</p>
      )}
      <label>
        Whistles to count
        <input
          name="whistleTarget"
          type="number"
          min={1}
          max={20}
          value={target}
          disabled={status !== "idle"}
          onChange={(e) => setTarget(Math.max(1, Math.min(20, Number(e.target.value) || 1)))}
        />
      </label>
      {status === "listening" ? (
        <button type="button" onClick={stop}>
          Stop listening
        </button>
      ) : (
        <button type="button" onClick={start} disabled={status === "starting"}>
          {status === "starting" ? "Starting…" : "Start listening"}
        </button>
      )}
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      {status !== "idle" && hub.configured && <HubStatusLine hub={hub} />}
      {alertHere && status !== "idle" && (
        <>
          <PushSwitch hub={hub} />
          <Alerts hub={hub} />
        </>
      )}
      <p aria-live="polite">
        Whistles: <output name="whistleCount">{whistles}</output> of {target}
      </p>
      <h3>Live scores</h3>
      <ul>
        {HEIMDALL_SOUNDS.map((sound) => (
          <li key={sound}>
            <label>
              {SOUND_LABELS[sound]}
              <meter min={0} max={1} value={scores?.[sound] ?? 0} />
            </label>
          </li>
        ))}
      </ul>
      <h3>Detected</h3>
      {events.length === 0 ? (
        <p>Nothing yet.</p>
      ) : (
        <ol aria-label="Detected sounds">
          {events.map((e, i) => (
            <li key={events.length - i}>
              {e.at.toLocaleTimeString()}: {describe(e)}
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}
