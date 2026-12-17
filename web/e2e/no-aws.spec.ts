import { chromium, expect, test } from "@playwright/test";

// Runs against the dev server started with the AWS settings left empty.

test("the ear page listens with no AWS settings", async ({ baseURL }) => {
  const browser = await chromium.launch({
    args: ["--use-fake-device-for-media-stream", "--use-fake-ui-for-media-stream"],
  });
  const page = await (await browser.newContext({ baseURL, permissions: ["microphone"] })).newPage();
  try {
    const errors: string[] = [];
    page.on("pageerror", (err) => errors.push(err.message));
    await page.goto("/#/ear");
    await page.getByRole("button", { name: "Start listening" }).click();
    await expect(page.getByRole("button", { name: "Stop listening" })).toBeVisible({
      timeout: 30_000,
    });
    await page.waitForFunction(() => (window.heimdallTrace?.frames.length ?? 0) >= 2, null, {
      timeout: 10_000,
    });
    expect(errors).toEqual([]);
  } finally {
    await browser.close();
  }
});

test("sign-in says it is not configured yet with no AWS settings", async ({ page }) => {
  const errors: string[] = [];
  page.on("console", (msg) => {
    if (msg.type() === "error") errors.push(msg.text());
  });
  page.on("pageerror", (err) => errors.push(err.message));

  await page.goto("/");
  await expect(page.getByText("Sign-in is not configured yet.")).toBeVisible();
  await page.getByRole("link", { name: "Open the ear page" }).click();
  await expect(page.getByRole("button", { name: "Start listening" })).toBeVisible();
  expect(errors).toEqual([]);
});
