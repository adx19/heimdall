import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { chromium, expect, test } from "@playwright/test";
import type { EarEvent, Frame, HeimdallSound } from "@heimdall/shared";

const FIXTURES = join(import.meta.dirname, "..", "..", "fixtures");

/** Expected sound events per clip; every other sound must stay silent. */
export const CLIP_EXPECTATIONS: Record<string, Partial<Record<HeimdallSound, number>>> = {
  doorbell: { doorbell: 1 },
  "smoke-alarm": { smoke_alarm: 1 },
  "baby-crying": { baby_crying: 1 },
  "cooker-whistles": { whistle: 3 },
  mixer: {},
  "tv-talk": {},
  "running-water": {},
  music: {},
};

function wavSeconds(path: string): number {
  const header = readFileSync(path).subarray(0, 44);
  return header.readUInt32LE(40) / header.readUInt32LE(28);
}

for (const [clip, expected] of Object.entries(CLIP_EXPECTATIONS)) {
  test(`${clip} produces ${JSON.stringify(expected)}`, async ({ baseURL }) => {
    const wav = join(FIXTURES, "clips", `${clip}.wav`);
    const browser = await chromium.launch({
      args: [
        "--use-fake-device-for-media-stream",
        "--use-fake-ui-for-media-stream",
        `--use-file-for-fake-audio-capture=${wav}%noloop`,
      ],
    });
    const page = await (
      await browser.newContext({ baseURL, permissions: ["microphone"] })
    ).newPage();
    try {
      const errors: string[] = [];
      page.on("pageerror", (err) => errors.push(err.message));
      await page.goto("/#/ear");
      await page.getByRole("button", { name: "Start listening" }).click();
      await expect(page.getByRole("button", { name: "Stop listening" })).toBeVisible({
        timeout: 30_000,
      });

      const endMs = wavSeconds(wav) * 1000 + 1000;
      await page.waitForFunction(
        (end) => (window.heimdallTrace?.frames.at(-1)?.t ?? 0) >= end,
        endMs,
        {
          timeout: endMs + 30_000,
          polling: 500,
        },
      );
      const trace = (await page.evaluate(() => window.heimdallTrace)) as {
        frames: Frame[];
        events: EarEvent[];
        top: string[][];
      };

      if (process.env.RECORD_TRACES) {
        mkdirSync(join(FIXTURES, "traces"), { recursive: true });
        writeFileSync(
          join(FIXTURES, "traces", `${clip}.json`),
          `${JSON.stringify({ clip, expected, frames: trace.frames, top: trace.top })}\n`,
        );
      }

      const counts: Partial<Record<HeimdallSound, number>> = {};
      for (const e of trace.events)
        if (e.type === "sound") counts[e.sound] = (counts[e.sound] ?? 0) + 1;
      expect(counts).toEqual(expected);
      expect(errors).toEqual([]);
    } finally {
      await browser.close();
    }
  });
}
