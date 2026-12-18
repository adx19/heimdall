import {
  DEVICE_NAME_MAX,
  HEIMDALL_SOUNDS,
  SOUND_LABELS,
  createEar,
  heardFrom,
  type EarEvent,
  type Frame,
} from "@heimdall/shared";
import { useEffect, useRef, useState, type CSSProperties } from "react";
import { EarIcon, SoundIcon } from "./icons.tsx";
import { timeOfDay } from "./labels.ts";
import { startListening, type Listener } from "./listen.ts";
import { History, HubStatusLine, PushSwitch, Takeover, useHub } from "./receiving.tsx";

type LoggedEvent = EarEvent & { at: Date };

declare global {
  interface Window {
    /** Recorded in development only, for the clip tests. */
    heimdallTrace?: { frames: Frame[]; events: EarEvent[]; top: string[][] };
  }
}

const TARGET_MIN = 1;
const TARGET_MAX = 20;

function describe(event: EarEvent): string {
  switch (event.type) {
    case "sound":
      return SOUND_LABELS[event.sound];
    case "whistle":
      return `Whistle ${event.n} of ${event.target}`;
    case "target_reached":
      return `Cooker done: ${event.target} whistles`;
  }
}

function soundOfEvent(event: EarEvent) {
  return event.type === "sound" ? event.sound : "whistle";
}

export function EarPage() {
  const [status, setStatus] = useState<"idle" | "starting" | "listening">("idle");
  const [error, setError] = useState("");
  const [target, setTarget] = useState(3);
  const [scores, setScores] = useState<Frame["scores"] | null>(null);
  const [level, setLevel] = useState(0);
  const [events, setEvents] = useState<LoggedEvent[]>([]);
  const [whistles, setWhistles] = useState(0);
  const [room, setRoom] = useState("Kitchen");
  const [alertHere, setAlertHere] = useState(false);
  const listener = useRef<Listener | null>(null);
  const roomName = room.trim();
  const hub = useHub(
    status !== "idle" && roomName ? { role: alertHere ? "both" : "ear", device: roomName } : null,
  );
  const idle = status === "idle";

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
      listener.current = await startListening((frame, top, loudness) => {
        const found = ear.push(frame);
        trace.frames.push(frame);
        trace.top.push(top);
        trace.events.push(...found);
        setScores(frame.scores);
        setLevel(loudness);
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
    setLevel(0);
    setStatus("idle");
  }

  const changeTarget = (by: number) =>
    setTarget((t) => Math.max(TARGET_MIN, Math.min(TARGET_MAX, t + by)));

  // Single-device mode: an alert covers everything until acknowledged. The ear keeps listening.
  if (alertHere && hub.incoming) return <Takeover hub={hub} />;

  return (
    <section className="page">
      <h2>Ear</h2>
      <p className="lede">
        Leave this device in a room, plugged in, with this page open. Sounds are recognised here;
        audio never leaves it.
      </p>

      <div className="panel">
        {hub.configured ? (
          <>
            <label>
              Room
              <input
                name="room"
                value={room}
                maxLength={DEVICE_NAME_MAX}
                disabled={!idle}
                onChange={(e) => setRoom(e.target.value)}
              />
            </label>
            <label className="check">
              <input
                type="checkbox"
                name="alertHere"
                checked={alertHere}
                disabled={!idle}
                onChange={(e) => setAlertHere(e.target.checked)}
              />
              Also alert on this device (single-device mode)
            </label>
          </>
        ) : (
          <p className="note">Alerts stay on this device: no home connection is set up yet.</p>
        )}

        <div className="field" role="group" aria-labelledby="target-label">
          <span id="target-label">Whistles to count</span>
          <div className="stepper">
            <button
              type="button"
              className="secondary"
              aria-label="One whistle fewer"
              disabled={!idle || target <= TARGET_MIN}
              onClick={() => changeTarget(-1)}
            >
              −
            </button>
            <output name="whistleTarget" aria-live="polite">
              {target}
            </output>
            <button
              type="button"
              className="secondary"
              aria-label="One whistle more"
              disabled={!idle || target >= TARGET_MAX}
              onClick={() => changeTarget(1)}
            >
              +
            </button>
          </div>
        </div>

        {status === "listening" ? (
          <button type="button" className="big secondary" onClick={stop}>
            Stop listening
          </button>
        ) : (
          <button type="button" className="big" onClick={start} disabled={status === "starting"}>
            {status === "starting" ? "Starting…" : "Start listening"}
          </button>
        )}
        {error && (
          <p className="error" role="alert">
            {error}
          </p>
        )}
        {!idle && hub.configured && <HubStatusLine hub={hub} />}
        {alertHere && !idle && <PushSwitch hub={hub} />}
      </div>

      {status === "listening" && (
        <div className="panel">
          <p className="listening">
            <EarIcon className="icon" />
            Listening in {roomName || "this room"}
          </p>
          <div className="level">
            <span id="level-label" className="note">
              Sound level
            </span>
            <div
              className="level-bar"
              role="meter"
              aria-labelledby="level-label"
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={Math.round(level * 100)}
            >
              <span style={{ "--level": level } as CSSProperties} />
            </div>
          </div>
          <p aria-live="polite">
            Whistles: <output name="whistleCount">{whistles}</output> of {target}
          </p>
        </div>
      )}

      <section className="page" aria-labelledby="heard-title">
        <h3 id="heard-title">Heard here</h3>
        {events.length === 0 ? (
          <p className="note">Nothing yet.</p>
        ) : (
          <ol className="history" aria-label="Detected sounds">
            {events.map((e, i) => {
              const sound = soundOfEvent(e);
              return (
                <li key={events.length - i} className={`sound-${sound}`}>
                  <span className="sound-tile">
                    <SoundIcon sound={sound} />
                  </span>
                  <div>
                    <p className="what">{describe(e)}</p>
                    <p className="meta">{timeOfDay(e.at)}</p>
                  </div>
                </li>
              );
            })}
          </ol>
        )}
      </section>

      {alertHere && !idle && <History hub={hub} />}

      <details>
        <summary>Details</summary>
        <h3>What the model hears</h3>
        <ul className="scores">
          {HEIMDALL_SOUNDS.map((sound) => (
            <li key={sound}>
              <label>
                {SOUND_LABELS[sound]}
                <meter min={0} max={1} value={scores?.[sound] ?? 0} />
              </label>
            </li>
          ))}
        </ul>
      </details>
    </section>
  );
}
