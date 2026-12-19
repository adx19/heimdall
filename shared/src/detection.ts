import { HEIMDALL_SOUNDS, type HeimdallSound, type SoundScores } from "./sounds.ts";

/** One model result: time in ms since listening started, and a score per Heimdall sound. */
export type Frame = { t: number; scores: SoundScores };

export type EarEvent =
  | { type: "sound"; sound: HeimdallSound; t: number }
  | { type: "whistle"; n: number; target: number; t: number }
  | { type: "target_reached"; target: number; t: number };

export type DetectorConfig = {
  /** A sound starts when its score stays at or above `on` for `minOnMs`. */
  on: number;
  minOnMs: number;
  /** It ends when its score stays below `off` for `minGapMs`. Shorter dips are the same sound. */
  off: number;
  minGapMs: number;
  /** No new event for this sound until this long after the previous one started. */
  cooldownMs: number;
};

/** Every threshold and time used by the ear, in one place. */
export const DETECTION = {
  /** Time between model results (the hop of the 0.975 s YAMNet window). */
  frameMs: 500,
  sounds: {
    doorbell: { on: 0.3, minOnMs: 0, off: 0.1, minGapMs: 1500, cooldownMs: 10_000 },
    smoke_alarm: { on: 0.3, minOnMs: 1000, off: 0.1, minGapMs: 3000, cooldownMs: 30_000 },
    baby_crying: { on: 0.3, minOnMs: 1000, off: 0.1, minGapMs: 3000, cooldownMs: 30_000 },
    whistle: { on: 0.12, minOnMs: 1000, off: 0.05, minGapMs: 2000, cooldownMs: 0 },
  } satisfies Record<HeimdallSound, DetectorConfig>,
  /**
   * YAMNet also scores a loud tonal whistle (a cooker or kettle) as "Alarm", up to 0.96. A frame
   * counts towards a smoke alarm only when its alarm score is at least this many times its whistle
   * score: real smoke alarms score almost nothing as a whistle (under 0.02 on the test clip).
   */
  smokeOverWhistle: 3,
  whistle: {
    /** A cooking session restarts after this long with no whistle. */
    sessionResetMs: 20 * 60_000,
  },
};

type DetectorState =
  | { phase: "idle"; lastStart: number | null }
  | { phase: "rising"; since: number; lastStart: number | null }
  | { phase: "active"; belowSince: number | null; lastStart: number | null };

type Change = { state: DetectorState; started?: number; ended?: number };

/** Time covered by the frames from `from` to `t`, counted in whole frames so timing jitter cannot flip a decision. */
function covered(from: number, t: number): number {
  return (Math.round((t - from) / DETECTION.frameMs) + 1) * DETECTION.frameMs;
}

/** Advances one sound's detector by one frame (hysteresis with minimum on time and gap). */
export function stepDetector(
  state: DetectorState,
  c: DetectorConfig,
  t: number,
  score: number,
): Change {
  switch (state.phase) {
    case "idle":
    case "rising": {
      if (score < c.on) return { state: { phase: "idle", lastStart: state.lastStart } };
      const since = state.phase === "rising" ? state.since : t;
      if (covered(since, t) < c.minOnMs)
        return { state: { phase: "rising", since, lastStart: state.lastStart } };
      const inCooldown = state.lastStart !== null && since - state.lastStart < c.cooldownMs;
      return {
        state: {
          phase: "active",
          belowSince: null,
          lastStart: inCooldown ? state.lastStart : since,
        },
        started: inCooldown ? undefined : since,
      };
    }
    case "active": {
      if (score >= c.off) return { state: { ...state, belowSince: null } };
      const belowSince = state.belowSince ?? t;
      if (covered(belowSince, t) <= c.minGapMs) return { state: { ...state, belowSince } };
      return { state: { phase: "idle", lastStart: state.lastStart }, ended: belowSince };
    }
  }
}

/** Runs all sound detectors and the whistle counter over a stream of frames. */
export function createEar({ whistleTarget }: { whistleTarget: number }) {
  const detectors = Object.fromEntries(
    HEIMDALL_SOUNDS.map((s) => [s, { phase: "idle", lastStart: null } as DetectorState]),
  ) as Record<HeimdallSound, DetectorState>;
  let whistleCount = 0;
  let lastWhistleActivity: number | null = null;

  return {
    push(input: Frame): EarEvent[] {
      const frame = withoutWhistleAlarm(input);
      const events: EarEvent[] = [];
      for (const sound of HEIMDALL_SOUNDS) {
        const change = stepDetector(
          detectors[sound],
          DETECTION.sounds[sound],
          frame.t,
          frame.scores[sound],
        );
        detectors[sound] = change.state;
        const whistleHeard =
          sound === "whistle" &&
          change.state.phase === "active" &&
          frame.scores.whistle >= DETECTION.sounds.whistle.off;
        if (change.started !== undefined) {
          events.push({ type: "sound", sound, t: change.started });
          if (sound === "whistle") events.push(...countWhistle(change.started));
        }
        if (whistleHeard) lastWhistleActivity = frame.t;
      }
      return events;
    },
  };

  /** Drops the smoke alarm score in a frame where it does not clearly dominate the whistle score. */
  function withoutWhistleAlarm(frame: Frame): Frame {
    const { smoke_alarm, whistle } = frame.scores;
    if (smoke_alarm >= DETECTION.smokeOverWhistle * whistle) return frame;
    return { ...frame, scores: { ...frame.scores, smoke_alarm: 0 } };
  }

  function countWhistle(t: number): EarEvent[] {
    const quietFor = lastWhistleActivity === null ? 0 : t - lastWhistleActivity;
    if (quietFor > DETECTION.whistle.sessionResetMs) whistleCount = 0;
    whistleCount += 1;
    const events: EarEvent[] = [{ type: "whistle", n: whistleCount, target: whistleTarget, t }];
    if (whistleCount === whistleTarget)
      events.push({ type: "target_reached", target: whistleTarget, t });
    return events;
  }
}
