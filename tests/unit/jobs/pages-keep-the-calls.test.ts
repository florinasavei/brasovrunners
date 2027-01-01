import { existsSync, readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

/**
 * BR-REQ-090-03 (§334, §1136, §1185) — a page that reads the scheduled jobs' calls out of Next's cache never expires its own
 * path. `revalidatePath` makes everything such a page kept read as missing *there* (`jobs/schedule-cache.ts`): after every
 * press on «Sarcini» the row «Monitoarele de producție» was red, with both monitors calling on time.
 */
const ROOT = path.resolve(__dirname, "../../..");
const read = (file: string) => readFileSync(path.join(ROOT, file), "utf8");

describe("BR-REQ-090-03 a press keeps the scheduled jobs' calls", () => {
  it("expires no page that shows them, but «Costuri» after the database's own brakes", () => {
    const pages = readdirSync(path.join(ROOT, "src/app"), { recursive: true, encoding: "utf8" })
      .map((file) => `src/app/${file.split(path.sep).join("/")}`)
      .filter((file) => file.endsWith("/page.tsx") && /@\/modules\/jobs\/(health|overview)"/.test(read(file)));
    expect(pages.length).toBeGreaterThanOrEqual(3);
    const expiring = pages
      .map((page) => page.replace(/page\.tsx$/, "actions.ts"))
      .filter((actions) => existsSync(path.join(ROOT, actions)))
      .map((actions) => [actions, (read(actions).match(/\brevalidatePath\(/g) ?? []).length] as const);
    expect(Object.fromEntries(expiring)).toEqual({
      // The brakes' answer and their refusal: Neon's own reading is kept a quarter of an hour, and nothing else drops it.
      "src/app/[locale]/admin/settings/costs/actions.ts": 2,
      "src/app/[locale]/admin/tasks/actions.ts": 0,
    });
  });
});
