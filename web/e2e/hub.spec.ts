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
    await expect(takeover(phone)).toContainText("Doorbell", { timeout: 30_000 });
    await expect(takeover(phone)).toContainText("Hall");
    await expect(takeover(partner)).toContainText("Doorbell");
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
    await expect(takeover(ear)).toContainText("Baby crying", { timeout: 30_000 });
    await expect(takeover(ear)).toContainText("Nursery");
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
    // The third whistle and "cooker done" come together, and the alert then covers the page.
    await expect(page.getByText("Kitchen: whistle 2 of 3")).toBeVisible({ timeout: 60_000 });
    await expect(takeover(page)).toContainText("Cooker done: 3 whistles", { timeout: 30_000 });
    await expect(takeover(page)).toContainText("Kitchen");
    await gotIt(page).click();
    await expect(alertItem(page, "Cooker done: 3 whistles")).toContainText("Acknowledged");
    expect(errors).toEqual([]);
  } finally {
    await browser.close();
  }
});
