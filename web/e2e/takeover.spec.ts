import { expect, test } from "@playwright/test";
import { alertItem, gotIt, sendFromEar, startReceiver, takeover } from "./devices.ts";

// The full-screen alert: in the sound's colour in both themes, and nothing else on the page
// until someone acknowledges it. "Cooker done" is used: it is never merged with other tests.

const HUB_WS = "ws://localhost:5191";
const COOKER = "rgb(249, 115, 22)";
const WHITE = "rgb(255, 255, 255)";

for (const colorScheme of ["light", "dark"] as const) {
  test(`${colorScheme} theme: an alert fills the whole screen in the sound's colour and covers everything`, async ({
    page,
  }) => {
    await page.emulateMedia({ colorScheme });
    await startReceiver(page, `Takeover ${colorScheme}`);
    const close = await sendFromEar(HUB_WS, `Takeover ${colorScheme} room`, {
      kind: "cooker_done",
      target: 4,
    });
    try {
      await expect(takeover(page)).toContainText(`Takeover ${colorScheme} room`);
      // The colour, and a flash that pulses towards white, never towards the page's background.
      await expect(takeover(page)).toHaveCSS("background-color", COOKER);
      await expect(page.locator(".takeover-flash")).toHaveCSS("background-color", WHITE);

      // Nothing else is on the page: no history, no header, nothing to scroll to.
      await expect(page.getByRole("list", { name: "Alerts" })).toHaveCount(0);
      await expect(page.getByRole("banner")).toBeHidden();
      const fits = await page.evaluate(
        () => document.documentElement.scrollHeight <= window.innerHeight,
      );
      expect(fits).toBe(true);
      const box = await takeover(page).boundingBox();
      expect(box).toMatchObject({ x: 0, y: 0, ...page.viewportSize() });

      await gotIt(page).click();
      await expect(takeover(page)).toHaveCount(0);
      await expect(alertItem(page, `Takeover ${colorScheme} room`)).toContainText("Acknowledged");
      await expect(page.getByRole("banner")).toBeVisible();
    } finally {
      close();
    }
  });
}
