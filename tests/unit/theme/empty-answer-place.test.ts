import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { theme } from "@/theme/theme";

/**
 * BR-REQ-041-01 (§1185) — the place of an action's answer, `#admin-alert`, is the second child of nearly every backoffice page's
 * `Stack`, empty on most visits: the `Stack` gave it a gap of its own, 24 to 32 empty pixels between the title and the page.
 * Out of the flow while it is empty, still there to land on and to speak. `tests/e2e/compact-page-head.spec.ts` measures it.
 */
describe("the place of an action's answer", () => {
  it("is out of the flow while it is empty, and never hidden", () => {
    const overrides = theme.components?.MuiCssBaseline?.styleOverrides;
    const styles = (typeof overrides === "function" ? overrides(theme) : overrides) as Record<string, unknown>;
    expect(styles["#admin-alert:empty"]).toEqual({ position: "absolute" });
    // Where it is the page's first child, the second keeps no gap from a box that is not there — over the `Stack`'s later layer.
    expect(styles["#admin-alert:empty:not(* + *) + *"]).toEqual({ marginTop: "0 !important" });
  });

  it("is really empty without an answer: no page puts a wrapper of its own inside it", () => {
    for (const page of ["(list)", "gallery/(list)", "pages/(list)", "registrations/(list)", "tasks"]) {
      const source = readFileSync(path.resolve(__dirname, `../../../src/app/[locale]/admin/${page}/page.tsx`), "utf8");
      expect(source, page).toMatch(/<Box id="admin-alert"[^>]*>\s*\{/);
    }
  });
});
