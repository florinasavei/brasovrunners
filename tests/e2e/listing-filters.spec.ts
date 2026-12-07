import { expect, test, type Page } from "@playwright/test";
import { hydrated } from "./support/featured-event";

/**
 * BR-REQ-041-01 — the listing's filters (`DECISIONS.md` §413, amending §133 and §401; the owner,
 * 2026-09-25: "un buton de filtre, collapsed by default, checkboxuri pe pill-uri și mai multe
 * filtre").
 *
 * Read against the sample seed's upcoming rows, by name, never by a count — other specs on both
 * projects add events to the same database: the featured "Crosul aniversar" (a race, mixed
 * surface, 10 km, medium), "Tură pe Tâmpa" (a group run on a trail, 14 km, medium) and
 * "Antrenament de intervale" (a group run on asphalt, hard, no distance).
 */

const RACE = "Crosul aniversar Brașov Runners";
const TRAIL_RUN = "Tură pe Tâmpa";
const INTERVALS = "Antrenament de intervale";

/**
 * The lead card's heading begins with its visually hidden «Alergarea principală:» (§470 amended: no chip, the frame says it),
 * and Playwright's text matcher reads clipped text too, so a title is matched with that prefix allowed.
 */
const titled = (name: string) =>
  new RegExp(`^\\s*(?:Alergarea principală:\\s*)?${name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\s*$`);
/** A card's or the hero's title, by its exact words — found in a closed fold too (the phone's "other events" folds past four cards). */
const heading = (page: Page, name: string) =>
  page.locator("#main").locator("h1, h2, h3").filter({ hasText: titled(name) });
const panel = (page: Page) => page.locator("#main").getByTestId("listing-filters");
/** A box by its own name and value — found in a closed fold too, where it has no role to find it by. */
const box = (page: Page, name: string, value: string) => panel(page).locator(`input[type="checkbox"][name="${name}"][value="${value}"]`);

test.describe("BR-REQ-041-01 the listing's filters are one collapsed button", () => {
  test("closed by default: one «Filtre» button, the boxes hidden, the hero and the list as before", async ({ page }) => {
    await page.goto("/ro/evenimente");
    const fold = panel(page);
    await expect(fold).toBeVisible();
    await expect(fold).not.toHaveAttribute("open", "");
    await expect(fold.locator("summary")).toHaveText("Filtre");
    await expect(page.getByRole("form", { name: "Filtrele alergărilor" })).toBeHidden();
    await expect(page.locator("#main").getByTestId("active-filters")).toHaveCount(0);
    await expect(heading(page, RACE)).toBeVisible();

    // The button and every box are thumb-sized (criterion 6); the pill each one draws is a small
    // chip, 24 pixels, the active-filter chips' own size (§424 — "Butonul de filtre e mult prea mare").
    const summaryBox = await fold.locator("summary").boundingBox();
    expect(Math.round(summaryBox!.height * 10) / 10).toBeGreaterThanOrEqual(44);
    const buttonPill = await fold.locator("summary > span").boundingBox();
    expect(Math.round(buttonPill!.height)).toBeLessThanOrEqual(26);
    expect(buttonPill!.width).toBeLessThanOrEqual(summaryBox!.width);
    await fold.locator("summary").click();
    const labels = fold.locator("form label");
    expect(await labels.count()).toBeGreaterThan(1);
    for (const label of await labels.all()) {
      const box = await label.boundingBox();
      const name = await label.innerText();
      expect.soft(Math.round(box!.height * 10) / 10, name).toBeGreaterThanOrEqual(44);
      const pill = await label.locator("> span").boundingBox();
      expect.soft(Math.round(pill!.height), name).toBeLessThanOrEqual(26);
    }
    // Groups drawn from the calendar's own values, each only where it narrows: the seed has two
    // kinds, three surfaces, two difficulties — and every row is free, so no cost group at all.
    const form = page.getByRole("form", { name: "Filtrele alergărilor" });
    await expect(form.getByRole("group", { name: "Tipul" })).toBeVisible();
    await expect(form.getByRole("group", { name: "Terenul" })).toBeVisible();
    await expect(form.getByRole("group", { name: "Dificultatea" })).toBeVisible();
    await expect(form.getByRole("checkbox", { name: "Gratuit", exact: true })).toHaveCount(0);
  });

  test("with a script each tick applies at once, OR within a group, and the hero follows", async ({ page }) => {
    await page.goto("/ro/evenimente");
    await hydrated(page);
    const fold = panel(page);
    await fold.locator("summary").click();

    // "Trail": the trail run only — the featured race is on a mixed surface, so it leaves the hero.
    await fold.getByRole("checkbox", { name: "Trail", exact: true }).check();
    await expect(page).toHaveURL(/[?&]surface=TRAIL(&|$)/);
    await expect(heading(page, TRAIL_RUN)).toBeVisible();
    await expect(heading(page, INTERVALS)).toHaveCount(0);
    await expect(heading(page, RACE)).toHaveCount(0);
    await expect(fold).toHaveAttribute("open", "");
    await expect(fold.locator("summary")).toHaveText("Filtre (1)");

    // "Mixt" too: either surface — the race is back at the top, the trail run still listed.
    await fold.getByRole("checkbox", { name: "Mixt", exact: true }).check();
    await expect(page).toHaveURL(/surface=TRAIL.*surface=MIXED|surface=MIXED.*surface=TRAIL/);
    await expect(heading(page, RACE)).toBeVisible();
    await expect(heading(page, TRAIL_RUN)).toBeVisible();
    await expect(heading(page, INTERVALS)).toHaveCount(0);

    // Closed, the ticks show as chips; one chip's ✕ unticks just that one, and the boxes follow.
    await fold.locator("summary").click();
    const active = page.locator("#main").getByTestId("active-filters");
    await expect(active).toBeVisible();
    await active.getByRole("link", { name: "Scoate filtrul: Trail" }).click();
    await expect(page).not.toHaveURL(/TRAIL/);
    await expect(heading(page, TRAIL_RUN)).toHaveCount(0);
    await expect(heading(page, RACE)).toBeVisible();
    await expect(box(page, "surface", "TRAIL")).not.toBeChecked();
    await expect(box(page, "surface", "MIXED")).toBeChecked();

    // "Șterge filtrele" is the plain listing again.
    await active.getByRole("link", { name: "Șterge filtrele" }).click();
    await expect(page).toHaveURL(/\/ro\/evenimente$/);
    await expect(heading(page, INTERVALS)).toBeAttached();
    await expect(page.locator("#main").getByTestId("active-filters")).toHaveCount(0);
  });

  test("AND across groups; an address from before the panel still means what it meant", async ({ page }) => {
    // A group run AND hard: the intervals only, no hero (the race is neither).
    await page.goto("/ro/evenimente?type=GROUP_RUN&difficulty=VERY_HARD");
    await expect(heading(page, INTERVALS)).toBeAttached();
    await expect(heading(page, TRAIL_RUN)).toHaveCount(0);
    await expect(heading(page, RACE)).toHaveCount(0);
    await expect(panel(page).locator("summary")).toHaveText("Filtre (2)");

    // Two kinds at once: everything the seed has upcoming.
    await page.goto("/ro/evenimente?type=RACE&type=GROUP_RUN");
    await expect(heading(page, RACE)).toBeVisible();
    await expect(heading(page, TRAIL_RUN)).toBeAttached();

    // `?type=RACE` — a link from the chip row — is still "races".
    await page.goto("/ro/evenimente?type=RACE");
    await expect(heading(page, RACE)).toBeVisible();
    await expect(heading(page, TRAIL_RUN)).toHaveCount(0);
    await expect(box(page, "type", "RACE")).toBeChecked();

    // Nothing matches: the page says so in the filters' words, and the way back is on it.
    await page.goto("/ro/evenimente?type=RACE&difficulty=HARD");
    await expect(page.locator("#main")).toContainText("Nicio alergare nu se potrivește filtrelor alese.");
    await expect(page.locator("#main").getByTestId("active-filters").getByRole("link", { name: "Șterge filtrele" })).toBeVisible();

    // English, in English.
    await page.goto("/en/events?type=RACE&difficulty=HARD");
    await expect(panel(page).locator("summary")).toHaveText("Filters (2)");
    await expect(page.locator("#main")).toContainText("No event matches the filters you chose.");
  });

  test("the past section has its own «Filtre»: `past-` names in the same address, and neither list narrows the other (§611)", async ({ page }) => {
    // The owner, 2026-10-01: «Am zis că vreau un filtru și la evenimentele trecute, la fel ca la cele
    // curente». The seed's one past event is last Sunday's group run, and other specs add more on
    // both projects, so the past panel is reached from an address that ticks two kinds — a box the
    // address ticks is always offered (§413, criterion 75) — never from a count of past rows.
    const ahead = (name: string) =>
      page.getByTestId("listing-cards").locator("h1, h2, h3").filter({ hasText: titled(name) });
    await page.goto("/ro/evenimente?past-type=RACE&past-type=GROUP_RUN");
    await hydrated(page);
    const section = page.locator("#main").getByTestId("past-events");
    const pastHeading = section.locator("> summary");
    // A past tick opens the fold and says it is filtered; the cards ahead are all there, unfiltered.
    await expect(section).toHaveAttribute("open", "");
    await expect(pastHeading).toHaveText(/^\s*Din trecut, după filtre \(\d+\)\s*$/);
    await expect(ahead(RACE)).toBeVisible();
    await expect(ahead(TRAIL_RUN)).toBeAttached();
    await expect(ahead(INTERVALS)).toBeAttached();
    await expect(panel(page).locator("summary")).toHaveText("Filtre");

    // Its own panel, inside the fold, counting its own ticks.
    const pastPanel = section.getByTestId("past-filters");
    await expect(pastPanel.locator("summary")).toHaveText("Filtre (2)");
    await pastPanel.locator("summary").click();
    await expect(page.getByRole("form", { name: "Filtrele alergărilor trecute" })).toBeVisible();

    // Untick «Concurs» there: only the past scope changes, and the heading names the kind left.
    await pastPanel.getByRole("checkbox", { name: "Concurs", exact: true }).uncheck();
    await expect(page).toHaveURL(/\/ro\/evenimente\?past-type=GROUP_RUN$/);
    await expect(pastHeading).toHaveText(/^\s*Din trecut — Alergare de grup \([1-9]\d*\)\s*$/);
    const pastWords = await pastHeading.innerText();
    await expect(pastPanel.locator("summary")).toHaveText("Filtre (1)");
    await expect(section).toHaveAttribute("open", "");
    await expect(ahead(RACE)).toBeVisible();
    await expect(ahead(TRAIL_RUN)).toBeAttached();
    await expect(ahead(INTERVALS)).toBeAttached();

    // Tick «Concurs» in the top panel: the cards ahead narrow, the past does not move.
    const fold = panel(page);
    await fold.locator("summary").click();
    await fold.getByRole("checkbox", { name: "Concurs", exact: true }).check();
    await expect(page).toHaveURL(/[?&]type=RACE(&|$)/);
    await expect(page).toHaveURL(/[?&]past-type=GROUP_RUN(&|$)/);
    await expect(fold.locator("summary")).toHaveText("Filtre (1)");
    await expect(ahead(RACE)).toBeVisible();
    await expect(ahead(TRAIL_RUN)).toHaveCount(0);
    await expect(pastHeading).toHaveText(pastWords);
    await expect(pastPanel.locator("summary")).toHaveText("Filtre (1)");
    await expect(section).toHaveAttribute("open", "");
  });

  test("the past section always carries its «Filtre», whether the window is uniform or mixed (§611)", async ({ page }) => {
    // The seed's one past event is last Sunday's group run (uniform: one kind, surface, band, cost);
    // other specs add more on both projects, so the window may be mixed. Either way the control is
    // there: the button always, and under it boxes when something narrows, else the one sentence.
    await page.goto("/ro/evenimente");
    await hydrated(page);
    const section = page.locator("#main").getByTestId("past-events");
    await section.locator("> summary").click();
    const pastPanel = section.getByTestId("past-filters");
    await expect(pastPanel.locator("summary")).toHaveText("Filtre");
    await pastPanel.locator("summary").click();
    const sentence = section.getByTestId("past-filters-nothing");
    if ((await sentence.count()) > 0) {
      await expect(sentence).toContainText("Toate alergările trecute sunt la fel");
      await expect(pastPanel.getByRole("checkbox")).toHaveCount(0);
    } else {
      await expect(pastPanel.getByRole("checkbox").first()).toBeVisible();
    }
  });

  test("the calendar reads the same address, keeps it through its own links, and carries the same button", async ({ page }) => {
    // The year the race falls in (it is three weeks out, so this year or the next).
    const now = new Date();
    let year = now.getFullYear();
    await page.goto(`/ro/calendar?year=${year}`);
    if ((await page.locator(`[aria-label*="${RACE}"]`).count()) === 0) {
      year += 1;
      await page.goto(`/ro/calendar?year=${year}`);
    }
    await expect(page.locator(`[aria-label*="${RACE}"]`).first()).toBeAttached();
    const intervalsUnfiltered = await page.locator(`[aria-label*="${INTERVALS}"]`).count();

    await page.goto(`/ro/calendar?year=${year}&type=RACE`);
    await expect(page.locator(`[aria-label*="${RACE}"]`).first()).toBeAttached();
    if (intervalsUnfiltered > 0) await expect(page.locator(`[aria-label*="${INTERVALS}"]`)).toHaveCount(0);
    await expect(panel(page).locator("summary")).toHaveText("Filtre (1)");
    // The month and year links keep the filter; the form keeps the year.
    await expect(page.getByRole("link", { name: "Lună", exact: true })).toHaveAttribute("href", /type=RACE/);
    // The old `?year=` was sent on to the year's own path (§574), and the form goes back to it.
    await expect(page).toHaveURL(new RegExp(`/ro/calendar/${year}\\?type=RACE$`));
    await expect(panel(page).locator("form")).toHaveAttribute("action", `/ro/calendar/${year}`);
  });
});

test.describe("BR-REQ-041-01 the filters work with no script at all", () => {
  /*
    The panel needs no script: a native `<details>`, a GET form, plain links. Since §413 nothing on
    the listing or the calendar sits behind a streamed `<Suspense>` boundary — React reveals a
    streamed region with an inline script, so a browser with scripts off used to be left with the
    loading shapes, the panel among them. These are that browser: scripts off, a real press on the
    fold, a real tick, a real press on «Aplică», and the narrowed page read as a person reads it.
  */
  test.describe("scripts off", () => {
    test.use({ javaScriptEnabled: false });

    test("the server's HTML is a complete GET form: a native fold, named boxes, an apply button, plain links", async ({ page }) => {
      await page.goto("/ro/evenimente?type=RACE");
      const html = await page.content();
      const form = html.match(/<form\b[^>]*>/)?.[0] ?? "";
      expect(form).toContain('method="get"');
      expect(form).toContain('action="/ro/evenimente"');
      expect(form).toContain('aria-label="Filtrele alergărilor"');
      expect(html).toMatch(/<details[^>]*data-testid="listing-filters"/);
      expect(html).toMatch(/<input type="checkbox" name="type" checked="" value="RACE"/);
      expect(html).toMatch(/<input type="checkbox" name="surface" value="TRAIL"/);
      // Since §498 every public button carries a glyph before its words, so the label is no longer
      // the button's first child: match the word anywhere inside the submit button.
      expect(html).toMatch(/<button[^>]*type="submit"[^>]*>(?:(?!<\/button>)[\s\S])*Aplică</);
      // An active chip is an ordinary link to the address without its tick.
      expect(html).toMatch(/<a[^>]*aria-label="Scoate filtrul: Concurs"[^>]*href="\/ro\/evenimente"/);
      // Nothing is left waiting for a script to reveal it (§413): no loading shape anywhere.
      await expect(page.locator("#main [role='status']")).toHaveCount(0);
    });

    test("on the listing: open the fold, tick a box in two groups, press «Aplică», read the narrowed list", async ({ page }) => {
      await page.goto("/ro/evenimente");
      // Everything the page has is shown, not only present in the HTML: the list and the panel.
      await expect(heading(page, RACE)).toBeVisible();
      await expect(heading(page, INTERVALS)).toBeAttached();
      await expect(heading(page, TRAIL_RUN)).toBeAttached();
      const fold = panel(page);
      await expect(fold.locator("summary")).toBeVisible();
      await fold.locator("summary").click();
      await expect(fold).toHaveAttribute("open", "");
      // Two groups, one box each: a group run AND on a trail (AND across groups, §413).
      await fold.getByRole("checkbox", { name: "Alergare de grup", exact: true }).check();
      await fold.getByRole("checkbox", { name: "Trail", exact: true }).check();
      await fold.getByRole("button", { name: "Aplică", exact: true }).click();

      // The form submits the groups in their order, one parameter each: the address a link would carry.
      await expect(page).toHaveURL(/\/ro\/evenimente\?type=GROUP_RUN&surface=TRAIL$/);
      // The trail run is both; the race is neither, the intervals are a group run on asphalt.
      await expect(heading(page, TRAIL_RUN)).toBeVisible();
      await expect(heading(page, RACE)).toHaveCount(0);
      await expect(heading(page, INTERVALS)).toHaveCount(0);
      // The ticks say themselves, closed, as links, and the boxes come back ticked from the server.
      await expect(panel(page).locator("summary")).toHaveText("Filtre (2)");
      await expect(box(page, "type", "GROUP_RUN")).toBeChecked();
      await expect(box(page, "surface", "TRAIL")).toBeChecked();
      const active = page.locator("#main").getByTestId("active-filters");
      await expect(active.getByRole("link", { name: "Scoate filtrul: Alergare de grup" })).toBeVisible();
      // One press takes one tick away again: the kind stays, the surface goes.
      await active.getByRole("link", { name: "Scoate filtrul: Trail" }).click();
      await expect(page).toHaveURL(/\/ro\/evenimente\?type=GROUP_RUN$/);
      await expect(heading(page, INTERVALS)).toBeAttached();
      await expect(heading(page, RACE)).toHaveCount(0);
    });

    test("«Eveniment special» is a box of «Tipul»: every date of no weekly series, OR with the types (§725)", async ({ page }) => {
      // The owner, 2026-10-11: «Aici la tip trebuie să pot vedea și evenimentele speciale». The seed
      // has no weekly series, so its three dates are all special and the box narrows nothing there —
      // it is reached from an address that ticks it, which always offers it (§413).
      await page.goto("/ro/evenimente?type=special");
      await expect(heading(page, RACE)).toBeVisible();
      await expect(heading(page, TRAIL_RUN)).toBeAttached();
      await expect(heading(page, INTERVALS)).toBeAttached();
      await expect(panel(page).locator("summary")).toHaveText("Filtre (1)");
      await expect(box(page, "type", "SPECIAL")).toBeChecked();
      const active = page.locator("#main").getByTestId("active-filters");
      await expect(active.getByRole("link", { name: "Scoate filtrul: Eveniment special" })).toHaveAttribute("href", "/ro/evenimente");

      const fold = panel(page);
      await fold.locator("summary").click();
      const group = page.getByRole("form", { name: "Filtrele alergărilor" }).getByRole("group", { name: "Tipul" });
      const special = group.locator("label").filter({ hasText: /^\s*Eveniment special\s*$/ });
      await expect(special).toBeVisible();
      const target = await special.boundingBox();
      expect(Math.round(target!.height * 10) / 10).toBeGreaterThanOrEqual(44);

      // With «Concurs» too: OR within the group — the race, and every special date beside it.
      await fold.getByRole("checkbox", { name: "Concurs", exact: true }).check();
      await fold.getByRole("button", { name: "Aplică", exact: true }).click();
      await expect(page).toHaveURL(/\/ro\/evenimente\?type=RACE&type=SPECIAL$/);
      await expect(heading(page, RACE)).toBeVisible();
      await expect(heading(page, TRAIL_RUN)).toBeAttached();

      // English, in English.
      await page.goto("/en/events?type=SPECIAL");
      await expect(page.locator("#main").getByTestId("active-filters").getByRole("link", { name: "Remove filter: Special event" })).toBeVisible();
    });

    test("on the calendar: the same fold, tick «Concurs», press «Aplică», read the narrowed year", async ({ page }) => {
      // The year the race falls in (it is three weeks out, so this year or the next).
      let year = new Date().getFullYear();
      await page.goto(`/ro/calendar?year=${year}`);
      if ((await page.locator(`[aria-label*="${RACE}"]`).count()) === 0) {
        year += 1;
        await page.goto(`/ro/calendar?year=${year}`);
      }
      await expect(page.locator(`[aria-label*="${RACE}"]`).first()).toBeVisible();
      const intervalsUnfiltered = await page.locator(`[aria-label*="${INTERVALS}"]`).count();

      // From early December the race, three weeks out, falls in the next year alone until the runs follow it there: a year of
      // one kind of event has nothing to narrow, and its panel is held, unseen (§575). The address that ticks «Concurs» always
      // offers the fold (§413): the same fold, from there.
      if (!(await panel(page).locator("summary").isVisible())) await page.goto(`/ro/calendar/${year}?type=RACE`);
      const fold = panel(page);
      await fold.locator("summary").click();
      await fold.getByRole("checkbox", { name: "Concurs", exact: true }).check();
      await fold.getByRole("button", { name: "Aplică", exact: true }).click();

      // The form kept the year it was on — its own path since §574 — and the year is narrowed to races.
      await expect(page).toHaveURL(new RegExp(`/ro/calendar/${year}\\?type=RACE$`));
      await expect(page.locator(`[aria-label*="${RACE}"]`).first()).toBeVisible();
      if (intervalsUnfiltered > 0) await expect(page.locator(`[aria-label*="${INTERVALS}"]`)).toHaveCount(0);
      await expect(panel(page).locator("summary")).toHaveText("Filtre (1)");
      await expect(page.locator("#main [role='status']")).toHaveCount(0);
    });
  });

  test("submitted natively — no island in the way — the form lands on the address a link would, and the page renders it", async ({ page }) => {
    await page.goto("/ro/evenimente");
    await hydrated(page);
    const fold = panel(page);
    await fold.locator("summary").click();
    // Tick without a change event and submit the form itself: exactly what a browser does with
    // scripts off, since the island only ever listens for `change`.
    await fold.locator("form").evaluate((form: HTMLFormElement) => {
      for (const selector of ['input[name="type"][value="RACE"]', 'input[name="surface"][value="TRAIL"]']) {
        (form.querySelector(selector) as HTMLInputElement).checked = true;
      }
      form.submit();
    });
    await expect(page).toHaveURL(/\/ro\/evenimente\?type=RACE&surface=TRAIL$/);
    // A race AND on a trail: nothing in the seed is both.
    await expect(heading(page, RACE)).toHaveCount(0);
    await expect(heading(page, TRAIL_RUN)).toHaveCount(0);
    // Closed again after the load, the ticks are chips; each is a plain link.
    await expect(panel(page)).not.toHaveAttribute("open", "");
    const active = page.locator("#main").getByTestId("active-filters");
    await expect(active.getByRole("link", { name: "Scoate filtrul: Concurs" })).toBeVisible();
    await active.getByRole("link", { name: "Scoate filtrul: Trail" }).click();
    await expect(page).not.toHaveURL(/TRAIL/);
    await expect(heading(page, RACE)).toBeVisible();
  });
});
