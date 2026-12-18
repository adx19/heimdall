import { join } from "node:path";
import { chromium, expect, type Browser, type Page } from "@playwright/test";

// Starts ears (each in its own Chromium, with a clip as its microphone) and receivers.

const CLIPS = join(import.meta.dirname, "..", "..", "fixtures", "clips");

export async function startEar(
  baseURL: string | undefined,
  clip: string,
  room: string,
  alertHere = false,
  prepare?: (ear: Page) => Promise<void>,
): Promise<{ browser: Browser; ear: Page; errors: string[] }> {
  const browser = await chromium.launch({
    args: [
      "--use-fake-device-for-media-stream",
      "--use-fake-ui-for-media-stream",
      `--use-file-for-fake-audio-capture=${join(CLIPS, `${clip}.wav`)}%noloop`,
    ],
  });
  const ear = await (await browser.newContext({ baseURL, permissions: ["microphone"] })).newPage();
  const errors: string[] = [];
  ear.on("pageerror", (err) => errors.push(err.message));
  await prepare?.(ear);
  await ear.goto("/#/ear");
  await ear.getByLabel("Room").fill(room);
  if (alertHere) await ear.getByLabel("Also alert on this device").check();
  await ear.getByRole("button", { name: "Start listening" }).click();
  await expect(ear.getByText("Connected to your home")).toBeVisible({ timeout: 30_000 });
  return { browser, ear, errors };
}

export async function startReceiver(page: Page, name: string) {
  await page.goto("/#/receiver");
  await page.getByLabel("This device's name").fill(name);
  await page.getByRole("button", { name: "Start receiving" }).click();
  await expect(page.getByText("Connected to your home")).toBeVisible();
}

export const alertItem = (page: Page, text: string) =>
  page.getByRole("list", { name: "Alerts" }).getByRole("listitem").filter({ hasText: text });

/** Fakes the browser's push service (test browsers have none): subscribing gives this endpoint. */
export async function fakePushService(page: Page, endpoint: string) {
  await page.addInitScript((endpoint) => {
    const subscription = {
      endpoint,
      expirationTime: null,
      options: { applicationServerKey: null, userVisibleOnly: true },
      toJSON: () => ({
        endpoint,
        expirationTime: null,
        keys: { p256dh: "BTestKey", auth: "TestAuth" },
      }),
      unsubscribe: async () => true,
    };
    let subscribed = false;
    PushManager.prototype.subscribe = async function () {
      subscribed = true;
      return subscription as unknown as PushSubscription;
    };
    PushManager.prototype.getSubscription = async function () {
      return subscribed ? (subscription as unknown as PushSubscription) : null;
    };
  }, endpoint);
}
