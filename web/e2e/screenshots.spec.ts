import { join } from "node:path";
import { devices, expect, test, type Browser, type Page } from "@playwright/test";
import {
  fakePushService,
  gotIt,
  sendFromEar,
  startEar,
  startReceiver,
  takeover,
} from "./devices.ts";

// Every screen on a phone and a laptop, in the light and the dark theme, into docs/screenshots.
// Run with `pnpm run screenshots` (about two minutes: the missed alert takes one).

const OUT = join(import.meta.dirname, "..", "..", "docs", "screenshots");
const HUB_WS = "ws://localhost:5192";
const PHONE = { ...devices["Pixel 7"], deviceScaleFactor: 2 };
const LAPTOP = { viewport: { width: 1280, height: 800 }, deviceScaleFactor: 1 };

type Shot = { page: Page; device: "phone" | "laptop" };

async function shoot(shots: Shot[], name: string, fullPage = false) {
  for (const { page, device } of shots) {
    for (const colorScheme of ["light", "dark"] as const) {
      await page.emulateMedia({ colorScheme, reducedMotion: "reduce" });
      // Let transitions settle; an alert waits out its flash (2.4 s with reduced motion).
      await page.waitForTimeout(name.startsWith("alert") ? 2_600 : 400);
      await page.screenshot({ path: join(OUT, `${name}-${device}-${colorScheme}.png`), fullPage });
    }
  }
}

async function newPage(browser: Browser, options: object, baseURL: string | undefined) {
  const context = await browser.newContext({ ...options, baseURL });
  await context.grantPermissions(["notifications"]);
  return context.newPage();
}

test("screenshots", async ({ browser, baseURL }) => {
  test.setTimeout(300_000);
  const phone = await newPage(browser, PHONE, baseURL);
  const laptop = await newPage(browser, LAPTOP, baseURL);
  const both: Shot[] = [
    { page: phone, device: "phone" },
    { page: laptop, device: "laptop" },
  ];

  await fakePushService(phone, "https://push.example/screenshot-phone");
  await fakePushService(laptop, "https://push.example/screenshot-laptop");
  for (const { page } of both) await page.goto("/");
  await expect(phone.getByRole("link", { name: /Ear.*listen for sounds/ })).toBeVisible();
  await shoot(both, "home", true);

  await startReceiver(phone, "My phone");
  await startReceiver(laptop, "Laptop");
  for (const { page } of both) {
    await page.goto("/#/setup");
    await expect(page.getByRole("heading", { name: "Set up your phone" })).toBeVisible();
  }
  await shoot(both, "setup", true);
  for (const { page } of both) await page.goto("/#/receiver");
  await expect(phone.getByText("Connected to your home")).toBeVisible();
  await expect(laptop.getByText("Connected to your home")).toBeVisible();
  await phone.getByRole("button", { name: "Turn on alerts" }).click();
  await laptop.getByRole("button", { name: "Turn on alerts" }).click();
  await expect(phone.getByText("Alerts are on")).toBeVisible();

  // One takeover per sound, acknowledged in turn.
  const sounds = [
    ["doorbell", "Front door", { kind: "sound", sound: "doorbell" }],
    ["smoke-alarm", "Kitchen", { kind: "sound", sound: "smoke_alarm" }],
    ["baby-crying", "Nursery", { kind: "sound", sound: "baby_crying" }],
  ] as const;
  for (const [name, room, heard] of sounds) {
    const close = await sendFromEar(HUB_WS, room, heard);
    await expect(takeover(phone)).toContainText(room);
    await expect(takeover(laptop)).toContainText(room);
    await shoot(both, `alert-${name}`);
    await gotIt(phone).click();
    await expect(takeover(laptop)).toHaveCount(0);
    close();
  }

  // The cooker: a whistle count, then "cooker done", left unacknowledged so it is missed.
  const closeCooker = await sendFromEar(HUB_WS, "Kitchen", { kind: "whistle", n: 3, target: 3 });
  closeCooker();
  const closeDone = await sendFromEar(HUB_WS, "Kitchen", { kind: "cooker_done", target: 3 });
  await expect(takeover(phone)).toContainText("Cooker done");
  await shoot(both, "alert-cooker");
  closeDone();
  const missedBy = Date.now() + 62_000;

  // The ear, idle and listening, while the cooker alert waits to be missed.
  const ears: Shot[] = [];
  const earBrowsers: Browser[] = [];
  for (const [device, options] of [
    ["phone", PHONE],
    ["laptop", LAPTOP],
  ] as const) {
    const { browser: earBrowser, ear } = await startEar(
      baseURL,
      "doorbell",
      "Hall",
      false,
      undefined,
      options,
    );
    earBrowsers.push(earBrowser);
    ears.push({ page: ear, device });
  }
  for (const { page } of ears)
    await expect(page.getByRole("list", { name: "Detected sounds" })).toContainText("Doorbell", {
      timeout: 30_000,
    });
  await shoot(ears, "ear-listening", true);
  for (const { page } of ears) await page.getByRole("button", { name: "Stop listening" }).click();
  await shoot(ears, "ear", true);
  for (const b of earBrowsers) await b.close();

  // History, as a receiver sees it when it opens later: Missed and Acknowledged badges.
  await phone.waitForTimeout(Math.max(0, missedBy - Date.now()));
  for (const { page } of both) {
    await page.reload();
    // The listening ears' doorbell may still be waiting: it covers the page until it is missed.
    await expect(takeover(page)).toHaveCount(0, { timeout: 75_000 });
    await expect(page.getByRole("list", { name: "Alerts" })).toContainText("Missed");
  }
  await shoot(both, "receiver", true);
});
