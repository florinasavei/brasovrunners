import { expect, type Locator } from "@playwright/test";

/**
 * Every box's name in `scope` reads whole (§1185). A label wider than its box loses its end behind a «…», which no other check
 * sees: the text is in the page, and the page does not scroll.
 */
export async function expectWholeLabels(scope: Locator) {
  const labels = scope.locator("label");
  expect(await labels.count()).toBeGreaterThan(0);
  await expect
    .poll(() =>
      labels.evaluateAll((all) =>
        all.filter((label) => label.clientWidth > 1 && label.scrollWidth > label.clientWidth + 1).map((label) => `${label.textContent}: ${label.clientWidth} of ${label.scrollWidth} px`),
      ),
    )
    .toEqual([]);
}
