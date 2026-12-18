import { join } from "node:path";
import { devices, expect, test, type APIRequestContext, type Page } from "@playwright/test";
import { alertItem, fakePushService, gotIt, startEar, startReceiver, takeover } from "./devices.ts";

// Demo scenarios, in real time, recorded as video into web/demo-output (git-ignored).
// The receiver is a phone (Pixel 7 size); each ear is a laptop-sized Chromium with a clip as
// its microphone. Run in this order with one worker: the hub merges the same sound within 15 s.

const HUB = "http://localhost:5192";
const VIDEOS = join(import.meta.dirname, "..", "demo-output", "ear-videos");
const LAPTOP_EAR = {
  viewport: { width: 1280, height: 800 },
  recordVideo: { dir: VIDEOS, size: { width: 1280, height: 800 } },
};

async function pushCount(request: APIRequestContext, endpoint: string) {
  const pushes = (await (await request.get(`${HUB}/pushes`)).json()) as { endpoint: string }[];
  return pushes.filter((p) => p.endpoint === endpoint).length;
}

async function receiver(page: Page, endpoint: string) {
  await fakePushService(page, endpoint);
  await startReceiver(page, "My phone");
  await page.getByRole("button", { name: "Turn on alerts" }).click();
  await expect(page.getByText("Alerts are on")).toBeVisible();
}

test.use({ permissions: ["notifications"] });

test("main flow: the doorbell reaches the phone, and Got it acknowledges it", async ({
  page,
  baseURL,
}) => {
  await receiver(page, "https://push.example/demo-main");
  const { browser, ear } = await startEar(
    baseURL,
    "doorbell",
    "Front door",
    false,
    undefined,
    LAPTOP_EAR,
  );
  try {
    await expect(takeover(page)).toContainText("Doorbell", { timeout: 30_000 });
    await expect(takeover(page)).toContainText("Front door");
    await page.waitForTimeout(3_000);
    await gotIt(page).click();
    await expect(alertItem(page, "Doorbell")).toContainText("Acknowledged by My phone");
    await page.waitForTimeout(2_000);
  } finally {
    await ear.close();
    await browser.close();
  }
});

test("cooker: three whistles are counted, then the cooker is done", async ({ page, baseURL }) => {
  await receiver(page, "https://push.example/demo-cooker");
  const { browser, ear } = await startEar(
    baseURL,
    "cooker-whistles",
    "Kitchen",
    false,
    undefined,
    LAPTOP_EAR,
  );
  try {
    await expect(page.getByText("Kitchen: whistle 1 of 3")).toBeVisible({ timeout: 60_000 });
    await expect(takeover(page)).toContainText("Cooker done: 3 whistles", { timeout: 60_000 });
    await page.waitForTimeout(3_000);
    await gotIt(page).click();
    await expect(alertItem(page, "Cooker done")).toContainText("Acknowledged by My phone");
    await page.waitForTimeout(2_000);
  } finally {
    await ear.close();
    await browser.close();
  }
});

test("single-device mode: one phone listens and alerts", async ({ baseURL }) => {
  const { browser, ear } = await startEar(baseURL, "baby-crying", "Nursery", true, undefined, {
    ...devices["Pixel 7"],
    recordVideo: { dir: VIDEOS, size: { width: 412, height: 839 } },
  });
  try {
    await expect(takeover(ear)).toContainText("Baby crying", { timeout: 30_000 });
    await ear.waitForTimeout(3_000);
    await gotIt(ear).click();
    await expect(alertItem(ear, "Baby crying")).toContainText("Acknowledged by Nursery");
    await ear.waitForTimeout(2_000);
  } finally {
    await ear.close();
    await browser.close();
  }
});

test("missed: nobody acknowledges the doorbell, so after a minute it is marked missed", async ({
  page,
  request,
  baseURL,
}) => {
  const endpoint = "https://push.example/demo-missed";
  await receiver(page, endpoint);
  const { browser, ear } = await startEar(
    baseURL,
    "doorbell",
    "Hall",
    false,
    undefined,
    LAPTOP_EAR,
  );
  try {
    await expect(takeover(page)).toContainText("Doorbell", { timeout: 30_000 });
    await expect(takeover(page)).toContainText("Missed.", { timeout: 75_000 });
    expect(await pushCount(request, endpoint)).toBe(4); // at 0, 15, 30 and 45 s
    // Opened later, the phone shows it in history as missed.
    await page.reload();
    await expect(takeover(page)).toHaveCount(0);
    await expect(alertItem(page, "Hall")).toContainText("Missed");
    await page.waitForTimeout(3_000);
  } finally {
    await ear.close();
    await browser.close();
  }
});

test("smoke alarm: it keeps repeating until someone acknowledges it", async ({
  page,
  request,
  baseURL,
}) => {
  const endpoint = "https://push.example/demo-smoke";
  await receiver(page, endpoint);
  const { browser, ear } = await startEar(
    baseURL,
    "smoke-alarm",
    "Kitchen",
    false,
    undefined,
    LAPTOP_EAR,
  );
  try {
    await expect(takeover(page)).toContainText("Smoke alarm", { timeout: 30_000 });
    await expect
      .poll(() => pushCount(request, endpoint), { timeout: 70_000 })
      .toBeGreaterThanOrEqual(5);
    await expect(takeover(page)).not.toContainText("Missed");
    await gotIt(page).click();
    await expect(alertItem(page, "Smoke alarm")).toContainText("Acknowledged by My phone");
    const after = await pushCount(request, endpoint);
    await page.waitForTimeout(20_000); // longer than one repeat
    expect(await pushCount(request, endpoint)).toBe(after);
  } finally {
    await ear.close();
    await browser.close();
  }
});
