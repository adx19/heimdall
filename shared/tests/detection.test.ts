import { describe, expect, test } from "vite-plus/test";
import {
  DETECTION,
  createEar,
  soundScores,
  type EarEvent,
  type Frame,
  type HeimdallSound,
} from "../src/index.ts";

const HOP = DETECTION.frameMs;

/** Builds frames for one sound from [score, durationMs] segments; other sounds stay at 0. */
function frames(sound: HeimdallSound, segments: [number, number][]): Frame[] {
  const out: Frame[] = [];
  let t = 0;
  for (const [score, ms] of segments) {
    for (let i = 0; i < ms / HOP; i++) {
      out.push({
        t,
        scores: { doorbell: 0, smoke_alarm: 0, baby_crying: 0, whistle: 0, [sound]: score },
      });
      t += HOP;
    }
  }
  return out;
}

function run(input: Frame[], whistleTarget = 3): EarEvent[] {
  const ear = createEar({ whistleTarget });
  return input.flatMap((f) => ear.push(f));
}

const starts = (events: EarEvent[], sound: HeimdallSound) =>
  events.filter((e) => e.type === "sound" && e.sound === sound);
const whistles = (events: EarEvent[]) => events.filter((e) => e.type === "whistle");

const HIGH = 0.9;
const QUIET = 0.01;

describe("sound detector", () => {
  test("a single doorbell (ding, short gap, dong) is one event", () => {
    const events = run(
      frames("doorbell", [
        [QUIET, 2000],
        [HIGH, 1000],
        [QUIET, 500],
        [HIGH, 1500],
        [QUIET, 5000],
      ]),
    );
    expect(starts(events, "doorbell")).toHaveLength(1);
  });

  test("a doorbell rung again within the cooldown is still one event", () => {
    const events = run(
      frames("doorbell", [
        [HIGH, 1500],
        [QUIET, 4000],
        [HIGH, 1500],
        [QUIET, 4000],
      ]),
    );
    expect(starts(events, "doorbell")).toHaveLength(1);
  });

  test("a doorbell rung again after the cooldown is a second event", () => {
    const gap = DETECTION.sounds.doorbell.cooldownMs + 2000;
    const events = run(
      frames("doorbell", [
        [HIGH, 1500],
        [QUIET, gap],
        [HIGH, 1500],
        [QUIET, 4000],
      ]),
    );
    expect(starts(events, "doorbell")).toHaveLength(2);
  });

  test("a blip shorter than the minimum time is ignored", () => {
    const blip = Math.max(HOP, DETECTION.sounds.smoke_alarm.minOnMs - HOP);
    const events = run(
      frames("smoke_alarm", [
        [QUIET, 2000],
        [HIGH, blip],
        [QUIET, 5000],
      ]),
    );
    expect(starts(events, "smoke_alarm")).toHaveLength(0);
  });

  test("a score between the off and on thresholds never starts an event", () => {
    const { on, off } = DETECTION.sounds.baby_crying;
    const events = run(frames("baby_crying", [[(on + off) / 2, 20_000]]));
    expect(starts(events, "baby_crying")).toHaveLength(0);
  });
});

describe("smoke alarm and whistles", () => {
  /** Frames with both a smoke alarm score and a whistle score. */
  const both = (smoke: number, whistle: number, ms: number): Frame[] =>
    frames("smoke_alarm", [[smoke, ms]]).map((f) => ({ ...f, scores: { ...f.scores, whistle } }));

  test("a loud whistle that also scores as an alarm is a whistle, never a smoke alarm", () => {
    const events = run([...both(0.96, 0.89, 10_000), ...both(0, 0, 5_000)]);
    expect(starts(events, "smoke_alarm")).toHaveLength(0);
    expect(whistles(events)).toHaveLength(1);
  });

  test("an alarm that clearly dominates the whistle score is still a smoke alarm", () => {
    const events = run(both(0.9, 0.02, 5_000));
    expect(starts(events, "smoke_alarm")).toHaveLength(1);
  });

  test("a smoke alarm during cooking is heard once the alarm clearly dominates", () => {
    const events = run([...both(0.8, 0.7, 4_000), ...both(0.9, 0.2, 4_000)]);
    expect(starts(events, "smoke_alarm")).toHaveLength(1);
  });
});

describe("whistle counter", () => {
  test("one long whistle counts once", () => {
    const events = run(
      frames("whistle", [
        [QUIET, 2000],
        [HIGH, 15_000],
        [QUIET, 6000],
      ]),
    );
    expect(whistles(events).map((e) => e.type === "whistle" && e.n)).toEqual([1]);
  });

  test("three short whistles count three", () => {
    const w: [number, number] = [HIGH, 1500];
    const q: [number, number] = [QUIET, 5000];
    const events = run(frames("whistle", [q, w, q, w, q, w, q]));
    expect(whistles(events).map((e) => e.type === "whistle" && e.n)).toEqual([1, 2, 3]);
  });

  test("a whistle interrupted by a brief dip counts once", () => {
    const events = run(
      frames("whistle", [
        [HIGH, 3000],
        [QUIET, 500],
        [HIGH, 3000],
        [QUIET, 6000],
      ]),
    );
    expect(whistles(events)).toHaveLength(1);
  });

  test("mixer noise between whistles adds no counts", () => {
    const mixer = (ms: number): Frame[] =>
      Array.from({ length: ms / HOP }, () => ({
        t: 0,
        scores: {
          doorbell: 0.02,
          smoke_alarm: 0.05,
          baby_crying: 0.03,
          whistle: DETECTION.sounds.whistle.on / 2,
        },
      }));
    const parts = [
      ...frames("whistle", [
        [QUIET, 1000],
        [HIGH, 2000],
        [QUIET, 3000],
      ]),
      ...mixer(10_000),
      ...frames("whistle", [
        [QUIET, 3000],
        [HIGH, 2000],
        [QUIET, 5000],
      ]),
    ].map((f, i) => ({ ...f, t: i * HOP }));
    const events = run(parts);
    expect(whistles(events)).toHaveLength(2);
    expect(events.filter((e) => e.type === "sound" && e.sound !== "whistle")).toHaveLength(0);
  });

  test("reports whistle n of target and target reached once", () => {
    const w: [number, number] = [HIGH, 1500];
    const q: [number, number] = [QUIET, 5000];
    const events = run(frames("whistle", [q, w, q, w, q, w, q]), 2);
    expect(whistles(events).map((e) => e.type === "whistle" && [e.n, e.target])).toEqual([
      [1, 2],
      [2, 2],
      [3, 2],
    ]);
    expect(events.filter((e) => e.type === "target_reached")).toHaveLength(1);
  });

  test("a long quiet period starts a new cooking session", () => {
    const w: [number, number] = [HIGH, 1500];
    const events = run(
      frames("whistle", [
        w,
        [QUIET, 5000],
        w,
        [QUIET, DETECTION.whistle.sessionResetMs + 1000],
        w,
        [QUIET, 5000],
      ]),
    );
    expect(whistles(events).map((e) => e.type === "whistle" && e.n)).toEqual([1, 2, 1]);
  });
});

describe("soundScores", () => {
  test("takes the highest score among the YAMNet classes mapped to each sound", () => {
    const scores = soundScores([
      { categoryName: "Doorbell", score: 0.2 },
      { categoryName: "Ding-dong", score: 0.6 },
      { categoryName: "Baby cry, infant cry", score: 0.3 },
      { categoryName: "Speech", score: 0.9 },
    ]);
    expect(scores).toEqual({ doorbell: 0.6, smoke_alarm: 0, baby_crying: 0.3, whistle: 0 });
  });
});
