import { expect, test } from "@playwright/test";
import { alertItem, startEar, startReceiver, takeover } from "../e2e/devices.ts";
import {
  PhoneTab,
  chromeNotificationVibrations,
  connectPorts,
  disconnectPorts,
  notificationsFor,
  patternOf,
  phoneTime,
  chromeToFront,
  notificationVibrationOff,
  screenOff,
  step,
  stillConnected,
} from "./phone.ts";

// The real thing on an Android phone over USB (`pnpm run test:phone`): the laptop is the
// Kitchen ear, the phone's Chrome is the receiver with its screen off, and real pushes go
// through the browser's push service. Needs Heimdall's alerts turned on once on the phone.

const WEB = 5173;
const HUB = 5190;
const HUB_URL = `http://localhost:${HUB}`;

type Push = { endpoint: string; payload: { title: string; alertId: string }; result: string };
async function pushesTo(endpoint: string): Promise<Push[]> {
  const all = (await (await fetch(`${HUB_URL}/pushes`)).json()) as Push[];
  return all.filter((p) => p.endpoint === endpoint);
}

async function until<T>(
  what: string,
  check: () => Promise<T | undefined> | T | undefined,
  timeoutMs: number,
) {
  const end = Date.now() + timeoutMs;
  while (Date.now() < end) {
    const value = await check();
    if (value) return value;
    await new Promise((r) => setTimeout(r, 1_000));
  }
  throw new Error(`Timed out waiting for ${what}.`);
}

test("a doorbell reaches the phone with its screen off, repeats until acknowledged, and the laptop sees the acknowledgement", async ({
  page,
  baseURL,
}) => {
  test.setTimeout(240_000);
  if (notificationVibrationOff())
    throw new Error(
      "Vibration for notifications is off on the phone (Settings, Sound and vibration). Turn it on, then run again.",
    );
  step("Linking ports over adb and opening a Heimdall tab in the phone's Chrome");
  connectPorts([WEB, HUB]);
  await chromeToFront();
  const phone = await PhoneTab.open(`http://localhost:${WEB}/#/receiver`);
  let ear: Awaited<ReturnType<typeof startEar>> | undefined;
  try {
    step("Phone tab open; joining as a receiver");
    // The phone receives (it remembers its name), and its push subscription reaches the hub.
    await phone.waitForText("Receiver");
    if (await phone.click("Start receiving")) await phone.waitForText("Connected to your home");
    await phone.waitForText("Alerts are on for this device", 15_000).catch(() => {
      throw new Error(
        "Turn on alerts on the phone once (Receiver, Turn on alerts), then run again.",
      );
    });
    const endpoint = await phone.run<string>(
      "navigator.serviceWorker.ready.then((r) => r.pushManager.getSubscription()).then((s) => s.endpoint)",
    );
    const phoneName = await phone.run<string>(
      'JSON.parse(localStorage.getItem("heimdall.receiver") ?? "{}").device',
    );

    step("Phone receiving with alerts on; starting the laptop receiver, then screen off");
    await startReceiver(page, "Laptop");
    screenOff();
    await page.waitForTimeout(3_000);
    const since = phoneTime();

    stillConnected();
    step("Screen off; playing the doorbell into the laptop ear");
    // The laptop hears the doorbell.
    ear = await startEar(baseURL, "doorbell", "Kitchen");
    const first = await until(
      "the doorbell push to the phone",
      async () => (await pushesTo(endpoint)).find((p) => p.payload.title === "Doorbell: Kitchen"),
      45_000,
    );
    expect(first.result).toBe("sent");
    const alertId = first.payload.alertId;

    step("Pushed; checking the notification and the vibration on the phone");
    // The phone posted the notification and vibrated for it, screen off. Android plays the site
    // channel's vibration, not the pattern sent with the notification, so any vibration from a
    // Chrome notification since the doorbell counts; the sound's own pattern is checked only on
    // the open receiver page.
    await until("the notification on the phone", () => notificationsFor(alertId) > 0, 20_000);
    const vibrated = () =>
      chromeNotificationVibrations(since).filter(
        (v) => !v.status.startsWith("ignored") && patternOf(v.played).length > 0,
      );
    await until("the notification's vibration", () => vibrated().length >= 1, 20_000);

    step("Seen; waiting for two repeats");
    // Nobody acknowledges: it is pushed again every 15 s and the phone vibrates again.
    await until(
      "two repeats",
      async () =>
        (await pushesTo(endpoint)).filter((p) => p.payload.alertId === alertId).length >= 3,
      45_000,
    );
    await until("a repeated vibration", () => vibrated().length >= 2, 20_000);
    expect(notificationsFor(alertId)).toBeGreaterThan(0);

    stillConnected();
    step("Repeated; waking the screen and pressing Got it on the phone");
    // Acknowledge on the phone; the laptop shows it, and the repeats stop.
    await chromeToFront();
    await phone.waitForText("Got it");
    await phone.screenshot("phone-alert");
    expect(await phone.click("Got it")).toBe(true);
    await expect(alertItem(page, "Kitchen")).toContainText(`Acknowledged by ${phoneName}`, {
      timeout: 15_000,
    });
    await expect(takeover(page)).toHaveCount(0);
    await phone.waitForText("Acknowledged by");
    await phone.screenshot("phone-acknowledged");
    step("Acknowledged; checking the repeats stop");
    const sent = (await pushesTo(endpoint)).filter((p) => p.payload.alertId === alertId).length;
    await page.waitForTimeout(20_000); // longer than one repeat
    expect((await pushesTo(endpoint)).filter((p) => p.payload.alertId === alertId)).toHaveLength(
      sent,
    );
  } finally {
    await ear?.browser.close();
    await phone.close();
    disconnectPorts([WEB, HUB]);
  }
});
