import { join } from "node:path";
import {
  chromium,
  expect,
  type Browser,
  type BrowserContextOptions,
  type Page,
} from "@playwright/test";

// Starts ears (each in its own Chromium, with a clip as its microphone) and receivers.

const CLIPS = join(import.meta.dirname, "..", "..", "fixtures", "clips");

export async function startEar(
  baseURL: string | undefined,
  clip: string,
  room: string,
  alertHere = false,
  prepare?: (ear: Page) => Promise<void>,
  context: BrowserContextOptions = {},
): Promise<{ browser: Browser; ear: Page; errors: string[] }> {
  const browser = await chromium.launch({
    args: [
      "--use-fake-device-for-media-stream",
      "--use-fake-ui-for-media-stream",
      `--use-file-for-fake-audio-capture=${join(CLIPS, `${clip}.wav`)}%noloop`,
    ],
  });
  const ear = await (
    await browser.newContext({ ...context, baseURL, permissions: ["microphone"] })
  ).newPage();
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
  // Pages in one browser share the remembered settings: another tab may have started receiving.
  await expect(page.getByLabel("This device's name")).toBeVisible();
  const stop = page.getByRole("button", { name: "Stop receiving" });
  if (await stop.isVisible()) await stop.click();
  await page.getByLabel("This device's name").fill(name);
  await page.getByRole("button", { name: "Start receiving" }).click();
  await expect(page.getByText("Connected to your home")).toBeVisible();
}

export const alertItem = (page: Page, text: string) =>
  page.getByRole("list", { name: "Alerts" }).getByRole("listitem").filter({ hasText: text });

/** The full-screen alert, and its Got it button. */
export const takeover = (page: Page) => page.getByRole("alertdialog");
export const gotIt = (page: Page) => takeover(page).getByRole("button", { name: "Got it" });

/** An ear without audio: joins the hub over a WebSocket and sends one label, as an ear page would. */
export async function sendFromEar(hubUrl: string, room: string, heard: unknown) {
  const socket = new WebSocket(hubUrl);
  await new Promise<void>((resolve, reject) => {
    socket.onerror = () => reject(new Error(`Could not reach the hub at ${hubUrl}`));
    socket.onopen = () => socket.send(JSON.stringify({ type: "join", role: "ear", device: room }));
    socket.onmessage = (event) => {
      if (JSON.parse(String(event.data)).type !== "joined") return;
      socket.send(JSON.stringify({ type: "event", heard }));
      resolve();
    };
  });
  return () => socket.close();
}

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
    // Kept across reloads, like a real subscription.
    const key = "fake-push-subscribed";
    PushManager.prototype.subscribe = async function () {
      sessionStorage.setItem(key, "1");
      return subscription as unknown as PushSubscription;
    };
    PushManager.prototype.getSubscription = async function () {
      return sessionStorage.getItem(key) ? (subscription as unknown as PushSubscription) : null;
    };
  }, endpoint);
}
