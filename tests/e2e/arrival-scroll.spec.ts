import { expect, test, type Page } from "@playwright/test";

/** BR-REQ-041-01, `DECISIONS.md` §1139 — a phone glides down to the runs and to the month; a desktop stays at the top. */
const scrollY = (page: Page) => page.evaluate(() => window.scrollY);
const isPhone = (page: Page) => (page.viewportSize()?.width ?? 0) < 600;
/** Longer than the wait and the glide together. */
const SETTLED_MS = 3000;

/** How far under the sticky header the target's top stands. */
const gapUnderHeader = (page: Page, id: string) =>
  page.evaluate((target) => {
    const header = document.querySelector("[data-sticky-header]")!.getBoundingClientRect();
    return document.getElementById(target)!.getBoundingClientRect().top - header.bottom;
  }, id);

for (const [path, id] of [
  ["/ro/evenimente", "runs"],
  ["/ro/calendar", "month"],
] as const) {
  test(`${path} glides to #${id} on a phone, and stays put elsewhere`, async ({ page }) => {
    await page.goto(path);
    await page.waitForTimeout(SETTLED_MS);
    if (!isPhone(page)) {
      expect(await scrollY(page)).toBe(0);
      return;
    }
    expect(await scrollY(page)).toBeGreaterThan(0);
    const gap = await gapUnderHeader(page, id);
    expect(gap).toBeGreaterThanOrEqual(0);
    expect(gap).toBeLessThan(40);
  });
}

test("a reader's touch stops it, a filter's address never starts it, the menu does", async ({ page }) => {
  test.skip(!isPhone(page), "a phone's");
  await page.goto("/ro/evenimente");
  await page.keyboard.press("Shift");
  await page.waitForTimeout(SETTLED_MS);
  expect(await scrollY(page)).toBe(0);

  await page.goto("/ro/evenimente?type=GROUP_RUN");
  await page.waitForTimeout(SETTLED_MS);
  expect(await scrollY(page)).toBe(0);

  // From the site's own link: no page load, the same glide; and Back leaves the reader's place alone.
  await page.goto("/ro/contact");
  await page.locator('header a[href="/ro/calendar"]').first().evaluate((link: HTMLElement) => link.click());
  await page.waitForURL(/\/ro\/calendar$/);
  await expect.poll(() => scrollY(page), { timeout: 6000 }).toBeGreaterThan(0);
  await page.waitForTimeout(SETTLED_MS);
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.locator('header a[href="/ro/evenimente"]').first().evaluate((link: HTMLElement) => link.click());
  await page.waitForURL(/\/ro\/evenimente$/);
  await page.goBack();
  await page.waitForURL(/\/ro\/calendar$/);
  await page.waitForTimeout(SETTLED_MS);
  expect(await scrollY(page)).toBe(0);
});
