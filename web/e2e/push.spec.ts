import { expect, test } from "@playwright/test";
import { alertItem, fakePushService, startEar, startReceiver, takeover } from "./devices.ts";

// Push alerts through the local hub. The hub records pushes instead of sending them
// (PUSH_SENDER=fake), and the browser's push service is faked, since test browsers have none.
// Showing the notification itself is checked on a phone: headless Chromium refuses notifications.
// Uses the smoke alarm clip: the hub tests use the other sounds, and repeats within 15 s merge.

const HUB = "http://localhost:5191";
const ENDPOINT = "https://push.example/test-phone";

test.use({ permissions: ["notifications"] });

test("the app is installable: a manifest with icons, and a service worker", async ({
  page,
  request,
}) => {
  const manifest = (await (await request.get("/manifest.webmanifest")).json()) as {
    name: string;
    display: string;
    start_url: string;
    icons: { src: string; sizes: string; purpose: string }[];
  };
  expect(manifest).toMatchObject({
    name: "Heimdall",
    display: "standalone",
    start_url: "/#/receiver",
  });
  for (const size of ["192x192", "512x512"])
    expect(manifest.icons.some((i) => i.sizes === size && i.purpose === "any")).toBe(true);
  for (const icon of manifest.icons) {
    const response = await request.get(icon.src);
    expect(response.headers()["content-type"]).toBe("image/png");
  }

  await page.goto("/#/receiver");
  const scope = await page.evaluate(async () => (await navigator.serviceWorker.ready).scope);
  expect(scope).toBe(new URL("/", page.url()).toString());
});

test("a receiver turns on alerts, gets one push for the smoke alarm, and Got it acknowledges it", async ({
  page,
  request,
  baseURL,
}) => {
  await fakePushService(page, ENDPOINT);
  await startReceiver(page, "My phone");
  await page.getByRole("button", { name: "Turn on alerts" }).click();
  await expect(page.getByText("Alerts are on for this device")).toBeVisible();

  const { browser, errors } = await startEar(baseURL, "smoke-alarm", "Kitchen");
  try {
    await expect(takeover(page)).toContainText("Smoke alarm", { timeout: 30_000 });
    await expect(takeover(page)).toContainText("Kitchen");
    const pushes = (
      (await (await request.get(`${HUB}/pushes`)).json()) as {
        endpoint: string;
        payload: { title: string; alertId: string; vibrate: number[]; ackUrl: string };
      }[]
    ).filter((p) => p.endpoint === ENDPOINT && p.payload.title === "Smoke alarm: Kitchen");
    // One alert; it may have repeated already, with the same alert id.
    expect(pushes.length).toBeGreaterThanOrEqual(1);
    expect(new Set(pushes.map((p) => p.payload.alertId)).size).toBe(1);
    const push = pushes[0]!.payload;
    expect(push.vibrate).toEqual([800, 200, 800, 200, 800]);
    expect(push.ackUrl).toBe(`${HUB}/push-ack`);

    // What the notification's "Got it" sends from the service worker.
    const ack = await request.post(push.ackUrl, {
      data: { endpoint: ENDPOINT, alertId: push.alertId },
    });
    expect(ack.status()).toBe(204);
    await expect(alertItem(page, "Smoke alarm")).toContainText("Acknowledged by My phone");
    expect(errors).toEqual([]);
  } finally {
    await browser.close();
  }
});

test("single-device mode: an ear that also alerts can turn on push alerts", async ({ baseURL }) => {
  const endpoint = "https://push.example/test-ear";
  const { browser, ear, errors } = await startEar(baseURL, "music", "My phone", true, (page) =>
    fakePushService(page, endpoint),
  );
  try {
    await ear.context().grantPermissions(["notifications"]);
    await ear.getByRole("button", { name: "Turn on alerts" }).click();
    await expect(ear.getByText("Alerts are on for this device")).toBeVisible();
    expect(errors).toEqual([]);
  } finally {
    await browser.close();
  }
});
