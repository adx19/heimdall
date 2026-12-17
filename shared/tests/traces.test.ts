// Replays score traces recorded from the real model (by the clip tests) through the detectors.
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { expect, test } from "vite-plus/test";
import { z } from "zod";
import { HEIMDALL_SOUNDS, createEar, type HeimdallSound } from "../src/index.ts";

const TRACES = join(import.meta.dirname, "..", "..", "fixtures", "traces");
const Scores = z.object(Object.fromEntries(HEIMDALL_SOUNDS.map((s) => [s, z.number()])));
const Trace = z.object({
  clip: z.string(),
  expected: z.partialRecord(z.enum(HEIMDALL_SOUNDS), z.number()),
  frames: z.array(z.object({ t: z.number(), scores: Scores })),
});

const traces = readdirSync(TRACES)
  .filter((f) => f.endsWith(".json"))
  .map((f) => Trace.parse(JSON.parse(readFileSync(join(TRACES, f), "utf8"))));

test("there is a recorded trace for every clip", () => {
  expect(traces.map((t) => t.clip).sort()).toEqual(
    readdirSync(join(TRACES, "..", "clips"))
      .filter((f) => f.endsWith(".wav"))
      .map((f) => f.replace(/\.wav$/, ""))
      .sort(),
  );
});

test.each(traces.map((t) => [t.clip, t] as const))(
  "%s trace gives the expected events",
  (_clip, trace) => {
    const ear = createEar({ whistleTarget: 3 });
    const counts: Partial<Record<HeimdallSound, number>> = {};
    for (const frame of trace.frames) {
      for (const e of ear.push(frame as Parameters<typeof ear.push>[0])) {
        if (e.type === "sound") counts[e.sound] = (counts[e.sound] ?? 0) + 1;
      }
    }
    expect(counts).toEqual(trace.expected);
  },
);
