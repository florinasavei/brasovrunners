import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

/**
 * BR-REQ-090-07 — a press on «Setări» → «Costuri» draws the page anew and keeps what the page keeps of the providers (§1136). An
 * expiry of the page's path after a save made each of those readings look missing: the scheduled jobs read «de rezolvat» until
 * their next real run, and Azure, which refuses after a few questions a minute, was asked once more.
 */
const SOURCE = readFileSync("src/app/[locale]/admin/settings/costs/actions.ts", "utf8").replace(/\r\n/g, "\n");
const ACTIONS = SOURCE.split(/^export async function /m)
  .slice(1)
  .map((body) => ({ name: body.slice(0, body.indexOf("(")), body }));

describe("the presses of «Costuri»", () => {
  it("land back on the page by a redirect, which draws it from the database", () => {
    expect(ACTIONS.map((action) => action.name)).toEqual([
      "updateNeonPlanAction",
      "updateVercelPlanAction",
      "updateJobCadenceAction",
      "updateTranslationBudgetAction",
      "updateBudgetThresholdsAction",
      "updateNeonLimitsAction",
    ]);
    for (const { name, body } of ACTIONS) expect(body, name).toContain("redirect(`${path}?saved=");
  });

  it("expire the page's path only for the database's limits, saved or refused half way: Neon's own answer is kept and has no tag", () => {
    expect(ACTIONS.filter(({ body }) => body.includes("revalidatePath(")).map((action) => action.name)).toEqual(["updateNeonLimitsAction"]);
    expect((ACTIONS.at(-1)?.body ?? "").split("revalidatePath(")).toHaveLength(3);
  });
});
