import { expect, test } from "@playwright/test";

test("the sign-in and sign-up screens load without console errors", async ({ page }) => {
  const errors: string[] = [];
  page.on("console", (msg) => {
    if (msg.type() === "error") errors.push(msg.text());
  });
  page.on("pageerror", (err) => errors.push(err.message));

  await page.goto("/");
  await expect(page).toHaveTitle("Heimdall");
  await expect(page.getByRole("link", { name: /Ear.*listen for sounds/ })).toBeVisible();
  await expect(page.getByRole("link", { name: /Receiver.*to be alerted/ })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Sign in" })).toBeVisible();

  await page.getByRole("button", { name: "Create an account" }).click();
  await expect(page.getByRole("heading", { name: "Create an account" })).toBeVisible();

  expect(errors).toEqual([]);
});

test("the ear page loads without console errors", async ({ page }) => {
  const errors: string[] = [];
  page.on("console", (msg) => {
    if (msg.type() === "error") errors.push(msg.text());
  });
  page.on("pageerror", (err) => errors.push(err.message));

  await page.goto("/#/ear");
  await expect(page.getByRole("heading", { name: "Ear", exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: "Start listening" })).toBeVisible();

  // What the model hears sits behind a collapsed Details toggle.
  const scores = page.getByRole("heading", { name: "What the model hears" });
  await expect(scores).toBeHidden();
  await page.getByText("Details", { exact: true }).click();
  await expect(scores).toBeVisible();
  expect(errors).toEqual([]);
});

test("the receiver page loads without console errors", async ({ page }) => {
  const errors: string[] = [];
  page.on("console", (msg) => {
    if (msg.type() === "error") errors.push(msg.text());
  });
  page.on("pageerror", (err) => errors.push(err.message));

  await page.goto("/#/receiver");
  await expect(page.getByRole("heading", { name: "Receiver" })).toBeVisible();
  await expect(page.getByText("Receiving is not configured yet.")).toBeVisible();
  expect(errors).toEqual([]);
});
