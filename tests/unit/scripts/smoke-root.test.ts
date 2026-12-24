import { afterEach, describe, expect, it, vi } from "vitest";
import { LISTING_PATH, ask, judgeRoot } from "../../../scripts/smoke.mjs";
import { routing } from "@/i18n/routing";

/**
 * BR-REQ-040-01 — the smoke's verdict on the site's root (§717, amending §353): a 307 to the listing
 * while «Pagina principală» is off, the home page's 200 when it is on, and never a 200 that is an
 * error document (the §353 failure mode: a redirect thrown from a page answered 200 with `__next_error__`).
 */
describe("§717 the smoke's verdict on the root", () => {
  it("accepts a 307 to the listing in either language, and the home page's 200", () => {
    expect(judgeRoot("ro", 307, "/ro/evenimente", "")).toMatchObject({ ok: true });
    expect(judgeRoot("en", 307, "https://club.example/en/events", "")).toMatchObject({ ok: true });
    expect(judgeRoot("ro", 200, "", '<main data-testid="home-page">…</main>')).toMatchObject({ ok: true });
  });

  it("accepts the previous build's 308 to the listing (§730: the migration window)", () => {
    expect(judgeRoot("ro", 308, "/ro/evenimente", "")).toMatchObject({ ok: true });
    expect(judgeRoot("en", 308, "https://club.example/en/events", "")).toMatchObject({ ok: true });
  });

  it("refuses a 308 elsewhere, a 307 elsewhere, a 200 that is an error document and a 200 that is not the home page", () => {
    expect(judgeRoot("ro", 308, "/ro/contact", "")).toMatchObject({ ok: false });
    expect(judgeRoot("ro", 308, "/en/events", "")).toMatchObject({ ok: false });
    // The other language's word under this language's prefix is a page that does not exist.
    expect(judgeRoot("ro", 308, "/ro/events", "")).toMatchObject({ ok: false });
    expect(judgeRoot("en", 307, "/en/evenimente", "")).toMatchObject({ ok: false });
    expect(judgeRoot("ro", 307, "/ro/contact", "")).toMatchObject({ ok: false });
    expect(judgeRoot("ro", 200, "", '<div id="__next_error__"></div><main data-testid="home-page"></main>')).toMatchObject({ ok: false });
    expect(judgeRoot("ro", 200, "", "<html><body>hello</body></html>")).toMatchObject({ ok: false });
    expect(judgeRoot("ro", 500, "", "")).toMatchObject({ ok: false });
  });

  it("reads the listing's path per language exactly as the routing maps it", () => {
    expect(LISTING_PATH).toEqual(routing.pathnames["/events"]);
  });
});

/** AGENTS.md §6.4 step 7 — the release's last check: one slow answer while the server starts is not a site that is down. */
describe("the smoke asks again when nothing answers in time", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("takes the answer that comes at the second asking, to the same question", async () => {
    const answer = new Response("{}");
    const asked = vi.fn().mockRejectedValueOnce(new Error("The operation was aborted due to timeout")).mockResolvedValueOnce(answer);
    vi.stubGlobal("fetch", asked);
    await expect(ask("https://club.example/ro", { redirect: "manual" })).resolves.toBe(answer);
    expect(asked).toHaveBeenCalledTimes(2);
    expect(asked).toHaveBeenLastCalledWith("https://club.example/ro", expect.objectContaining({ redirect: "manual" }));
  });

  it("still fails when nothing answers three times, with the reason", async () => {
    const asked = vi.fn().mockRejectedValue(new Error("fetch failed"));
    vi.stubGlobal("fetch", asked);
    await expect(ask("https://club.example/ro")).rejects.toThrow("fetch failed");
    expect(asked).toHaveBeenCalledTimes(3);
  });

  it("asks once when there is an answer, an error among them", async () => {
    const asked = vi.fn().mockResolvedValue(new Response("", { status: 500 }));
    vi.stubGlobal("fetch", asked);
    await expect(ask("https://club.example/ro")).resolves.toMatchObject({ status: 500 });
    expect(asked).toHaveBeenCalledTimes(1);
  });
});
