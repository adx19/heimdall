import { expect, test } from "@playwright/test";
import {
  alertItem,
  fakePushService,
  gotIt,
  sendFromEar,
  startReceiver,
  takeover,
} from "./devices.ts";

// Repeats through the local hub, which runs here with short timings (REPEAT_EVERY_MS=1500,
// MISSED_AFTER_MS=4500) so a test takes seconds, not a minute. The ear is a plain WebSocket
// sending "cooker done", which is never merged with other tests' alerts.

const HUB = "http://localhost:5191";
const HUB_WS = "ws://localhost:5191";

type Push = { endpoint: string; payload: { title: string; alertId: string } };
/** Pushes to this endpoint whose title names `about` (the home may hold other tests' alerts). */
const pushesTo = async (
  request: import("@playwright/test").APIRequestContext,
  endpoint: string,
  about: string,
) =>
  ((await (await request.get(`${HUB}/pushes`)).json()) as Push[]).filter(
    (p) => p.endpoint === endpoint && p.payload.title.includes(about),
  );

test.use({ permissions: ["notifications"] });

test("an alert nobody acknowledges is pushed again, then marked missed, and can still be acknowledged", async ({
  page,
  request,
}) => {
  const endpoint = "https://push.example/repeat-phone";
  await fakePushService(page, endpoint);
  await startReceiver(page, "Repeat phone");
  await page.getByRole("button", { name: "Turn on alerts" }).click();
  await expect(page.getByText("Alerts are on for this device")).toBeVisible();

  const close = await sendFromEar(HUB_WS, "Repeat kitchen", { kind: "cooker_done", target: 2 });
  try {
    await expect(takeover(page)).toContainText("Cooker done: 2 whistles");
    await expect(takeover(page)).toContainText("Repeat kitchen");

    await expect(takeover(page)).toContainText("Missed.", { timeout: 10_000 });
    const pushes = await pushesTo(request, endpoint, "Repeat kitchen");
    expect(pushes.length).toBeGreaterThanOrEqual(3); // at 0, 1.5 and 3 s
    expect(new Set(pushes.map((p) => p.payload.alertId)).size).toBe(1);
    // It arrived while this page was open, so it stays on screen, marked missed.
    await expect(takeover(page)).toContainText("Missed.");

    await gotIt(page).click();
    await expect(takeover(page)).toHaveCount(0);
    await expect(alertItem(page, "Repeat kitchen")).toContainText("Acknowledged by Repeat phone");
    const after = (await pushesTo(request, endpoint, "Repeat kitchen")).length;
    await page.waitForTimeout(2_000); // longer than one repeat
    expect((await pushesTo(request, endpoint, "Repeat kitchen")).length).toBe(after);
  } finally {
    close();
  }
});

test("the setup screen lists the steps, and a test alert reaches this device only", async ({
  page,
  request,
}) => {
  const errors: string[] = [];
  page.on("pageerror", (err) => errors.push(err.message));
  const endpoint = "https://push.example/setup-phone";
  await fakePushService(page, endpoint);
  await startReceiver(page, "Setup phone");
  await page.getByRole("link", { name: "Set up your phone" }).click();
  await expect(page.getByRole("heading", { name: "Set up your phone" })).toBeVisible();
  const steps = page.getByRole("list", { name: "Setup steps" }).getByRole("listitem");
  await expect(steps).toHaveCount(4);
  await expect(steps.nth(2)).toContainText("Flash notifications");

  // Ticked steps are remembered.
  await page.getByLabel("I have turned it on").check();
  await page.reload();
  await expect(page.getByLabel("I have turned it on")).toBeChecked();
  await page.getByRole("button", { name: "Turn on alerts" }).click();
  await expect(page.getByText("Alerts are on for this device")).toBeVisible();

  await page.getByRole("button", { name: "Send a test alert" }).click();
  await expect(takeover(page)).toContainText("Test alert");
  await expect(takeover(page)).toContainText("Sent to this device as a notification too.");
  const pushes = await pushesTo(request, endpoint, "Test alert");
  expect(pushes.map((p) => p.payload.title)).toEqual(["Test alert: Setup phone"]);
  await gotIt(page).click();
  await expect(takeover(page)).toHaveCount(0);
  expect(errors).toEqual([]);
});
