import { expect, test } from "@playwright/test";
import { alertItem, gotIt, startEar, startReceiver, takeover } from "./devices.ts";
// Ears and receivers through the local hub. Each test uses a different clip, because the hub
// keeps one home in memory and the same sound within a few seconds gives only one alert.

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

    await expect(takeover(phone)).toContainText("Doorbell");
    await expect(takeover(partner)).toContainText("Hall");
    await gotIt(phone).click();
    await expect(takeover(partner)).toHaveCount(0);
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
    await gotIt(ear).click();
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
