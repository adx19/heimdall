import {
  HEIMDALL_SOUNDS,
  createEar,
  type EarEvent,
  type Frame,
  type HeimdallSound,
} from "@heimdall/shared";
import { useEffect, useRef, useState } from "react";
import { startListening, type Listener } from "./listen.ts";

const LABELS: Record<HeimdallSound, string> = {
  doorbell: "Doorbell",
  smoke_alarm: "Smoke alarm",
  baby_crying: "Baby crying",
  whistle: "Cooker whistle",
};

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
      return LABELS[event.sound];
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
  const listener = useRef<Listener | null>(null);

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
        for (const e of found) if (e.type === "whistle") setWhistles(e.n);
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
      <p>Sounds are recognised on this device. Audio never leaves it.</p>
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
      <p aria-live="polite">
        Whistles: <output name="whistleCount">{whistles}</output> of {target}
      </p>
      <h3>Live scores</h3>
      <ul>
        {HEIMDALL_SOUNDS.map((sound) => (
          <li key={sound}>
            <label>
              {LABELS[sound]}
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
