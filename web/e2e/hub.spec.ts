import { join } from "node:path";
import { chromium, expect, test, type Browser, type Page } from "@playwright/test";

// Ears and receivers through the local hub. Each test uses a different clip, because the hub
// keeps one home in memory and the same sound within a few seconds gives only one alert.

const CLIPS = join(import.meta.dirname, "..", "..", "fixtures", "clips");

async function startEar(
  baseURL: string | undefined,
  clip: string,
  room: string,
  alertHere = false,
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
  await ear.goto("/#/ear");
  await ear.getByLabel("Room").fill(room);
  if (alertHere) await ear.getByLabel("Also alert on this device").check();
  await ear.getByRole("button", { name: "Start listening" }).click();
  await expect(ear.getByText("Connected to your home")).toBeVisible({ timeout: 30_000 });
  return { browser, ear, errors };
}

async function startReceiver(page: Page, name: string) {
  await page.goto("/#/receiver");
  await page.getByLabel("This device's name").fill(name);
  await page.getByRole("button", { name: "Start receiving" }).click();
  await expect(page.getByText("Connected to your home")).toBeVisible();
}

const alertItem = (page: Page, text: string) =>
  page.getByRole("list", { name: "Alerts" }).getByRole("listitem").filter({ hasText: text });

test("an ear's doorbell alerts every receiver, and an acknowledgement reaches both", async ({
  context,
  baseURL,
}) => {
  const phone = await context.newPage();
  const partner = await context.newPage();
  const pageErrors: string[] = [];
  for (const page of [phone, partner]) page.on("pageerror", (err) => pageErrors.push(err.message));
  await startReceiver(phone, "My phone");
  await startReceiver(partner, "Partner's phone");

  const { browser, errors } = await startEar(baseURL, "doorbell", "Hall");
  try {
    await expect(alertItem(phone, "Doorbell")).toContainText("Hall", { timeout: 30_000 });
    await expect(alertItem(partner, "Doorbell")).toContainText("Hall");

    await alertItem(phone, "Doorbell").getByRole("button", { name: "Acknowledge" }).click();
    await expect(alertItem(phone, "Doorbell")).toContainText("Acknowledged by My phone");
    await expect(alertItem(partner, "Doorbell")).toContainText("Acknowledged by My phone");
    await expect(alertItem(partner, "Doorbell").getByRole("button")).toHaveCount(0);
    expect([...errors, ...pageErrors]).toEqual([]);
  } finally {
    await browser.close();
  }
});

test("single-device mode: the ear alerts on its own screen", async ({ baseURL }) => {
  const { browser, ear, errors } = await startEar(baseURL, "baby-crying", "Nursery", true);
  try {
    await expect(alertItem(ear, "Baby crying")).toContainText("Nursery", { timeout: 30_000 });
    await alertItem(ear, "Baby crying").getByRole("button", { name: "Acknowledge" }).click();
    await expect(alertItem(ear, "Baby crying")).toContainText("Acknowledged by Nursery");
    expect(errors).toEqual([]);
  } finally {
    await browser.close();
  }
});

test("a receiver follows the whistle count and is alerted when the cooker is done", async ({
  page,
  baseURL,
}) => {
  await startReceiver(page, "My phone");
  const { browser, errors } = await startEar(baseURL, "cooker-whistles", "Kitchen");
  try {
    await expect(page.getByText("Kitchen: whistle 3 of 3")).toBeVisible({ timeout: 60_000 });
    await expect(alertItem(page, "Cooker done: 3 whistles")).toContainText("Kitchen");
    expect(errors).toEqual([]);
  } finally {
    await browser.close();
  }
});
