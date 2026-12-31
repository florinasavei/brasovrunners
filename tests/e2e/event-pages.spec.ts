import { expect, test } from "@playwright/test";
import { todayInBrasov } from "./support/dates";
import { openFold } from "./support/fold";

/**
 * BR-REQ-041-01 — mobile-first journeys.
 * BR-REQ-070-03 — public content is machine-readable.
 * BR-REQ-040-02 — no cross-locale content fallback.
 *
 * These run against the seeded database, so `docker compose up -d db && yarn db:seed` first.
 * The mobile project runs at 320px, the narrowest width criterion 1 names.
 */

// CI's Chromium sometimes measures a tap target a hair under a whole pixel (43.9999…), a
// sub-pixel layout rounding artefact rather than a real miss — round to a tenth of a pixel
// before comparing against a minimum.
const roundToTenth = (value: number) => Math.round(value * 10) / 10;

test.describe("BR-REQ-041-01 the event list on a phone", () => {
  test("has no horizontal scrolling and no clipped text", async ({ page }) => {
    await page.goto("/ro/evenimente");

    // Criterion 1: the document must never be wider than the viewport.
    const overflow = await page.evaluate(() => ({
      documentWidth: document.documentElement.scrollWidth,
      viewportWidth: document.documentElement.clientWidth,
    }));
    expect(overflow.documentWidth).toBeLessThanOrEqual(overflow.viewportWidth);
  });

  // BR-REQ-041-01 criterion 5 (`DECISIONS.md` §137): the month is the grid on every width,
  // the list one press away, and the choice is kept by the month links.
  test("shows the month as a grid, and as a list when asked", async ({ page }) => {
    // The calendar is its own page since §251; the listing is the events themselves.
    await page.goto("/ro/calendar");
    const main = page.locator("#main");
    await expect(main.getByRole("table")).toBeVisible();
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(overflow).toBeLessThanOrEqual(0);
    // One tooltip per entry, and it is MUI's (§367): no entry carries the browser's `title` too.
    await expect(main.locator("[role=table] a[title], [role=table] a [title]")).toHaveCount(0);

    // The list is the month's own path with `/list` at its end (§574), no longer `?view=list`.
    await main.getByRole("link", { name: "Listă", exact: true }).click();
    await expect(page).toHaveURL(/\/ro\/calendar\/\d{4}-\d{2}\/list$/);
    await expect(main.getByRole("table")).toHaveCount(0);
    // The next-month arrow keeps the list.
    expect(await main.getByRole("link", { name: "Luna următoare" }).getAttribute("href")).toMatch(/\/list$/);
    await main.getByRole("link", { name: "Calendar", exact: true }).click();
    await expect(page).not.toHaveURL(/\/list$/);
    await expect(main.getByRole("table")).toBeVisible();
  });

  // §487: the calendar page's head on a phone — the H1 and a «?» fold in place of the intro
  // paragraph, the selects and ‹ Azi › on one row, the two chip pairs on the next.
  test("keeps the calendar's head compact on a phone", async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== "mobile", "the compact head is the phone's; from sm the head is unchanged");
    await page.goto("/ro/calendar");
    const main = page.locator("#main");
    await expect(main.getByRole("table")).toBeVisible();

    // The intro sentence is not a paragraph on a phone: it is inside the closed fold.
    const intro = "Luna clubului: alergările săptămânale și cursele, pe zile.";
    await expect(main.locator("p", { hasText: intro }).filter({ visible: true })).toHaveCount(0);

    // The «?» is a native fold with a name and a 44-pixel target; opened, it shows the sentence and both links.
    const fold = main.getByTestId("calendar-intro-help");
    const summary = fold.locator("summary");
    await expect(summary).toHaveAttribute("aria-label", /calendar/i);
    const summaryBox = await summary.boundingBox();
    expect(roundToTenth(summaryBox?.height ?? 0)).toBeGreaterThanOrEqual(44);
    expect(roundToTenth(summaryBox?.width ?? 0)).toBeGreaterThanOrEqual(44);
    await summary.click();
    await expect(fold).toHaveAttribute("open", "");
    await expect(fold.getByText(intro)).toBeVisible();
    await expect(fold.getByRole("link", { name: "Google Calendar" })).toHaveAttribute("href", /^https:\/\/calendar\.google\.com\/calendar\/r\?cid=webcal%3A%2F%2F/);
    await expect(fold.getByRole("link", { name: "Apple / Outlook" })).toHaveAttribute("href", /^webcal:\/\/.+\/ro\/events\/calendar\.ics$/);
    await summary.click();
    await expect(fold).not.toHaveAttribute("open", "");

    // One row: the selects, the arrows and «Azi», none of them under 44 pixels, the row no taller than one of them.
    const periodRow = main.getByTestId("calendar-period-row");
    const rowBox = await periodRow.boundingBox();
    expect(rowBox?.height ?? 99).toBeLessThanOrEqual(48);
    for (const control of [
      periodRow.locator("select").first(),
      periodRow.locator("select").last(),
      main.getByRole("link", { name: "Luna anterioară" }),
      main.getByRole("link", { name: "Azi", exact: true }),
      main.getByRole("link", { name: "Luna următoare" }),
    ]) {
      const box = await control.boundingBox();
      expect(roundToTenth(box?.height ?? 0)).toBeGreaterThanOrEqual(44);
    }

    // The month's longest name fits its select at 320 pixels: the value is never clipped.
    // Measured as drawn (§487): the select capitalises the month (`text-transform: capitalize`),
    // and «Septembrie» is wider than «septembrie», so the option's raw text would under-measure it.
    // The select's own transform and letter spacing are applied before `measureText`.
    const fits = await periodRow.locator("select").first().evaluate((select: HTMLSelectElement) => {
      const style = getComputedStyle(select);
      const context = document.createElement("canvas").getContext("2d");
      if (!context) return { widest: 0, room: 0, transform: "" };
      context.font = `${style.fontWeight} ${style.fontSize} ${style.fontFamily}`;
      if (style.letterSpacing !== "normal") context.letterSpacing = style.letterSpacing;
      const drawn = (text: string) =>
        style.textTransform === "uppercase"
          ? text.toLocaleUpperCase("ro")
          : style.textTransform === "lowercase"
            ? text.toLocaleLowerCase("ro")
            : style.textTransform === "capitalize"
              ? text.replace(/(^|\s)(\p{L})/gu, (_match, space: string, letter: string) => space + letter.toLocaleUpperCase("ro"))
              : text;
      const widest = Math.max(...Array.from(select.options, (option) => context.measureText(drawn(option.text)).width));
      const room = select.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight);
      return { widest, room, transform: style.textTransform };
    });
    // The transform is the one the page draws with; a change to it is a change to this check.
    expect(fits.transform).toBe("capitalize");
    expect(fits.widest).toBeLessThanOrEqual(fits.room);

    // The chip pairs on their own row, the period heading still the section's name.
    const chipRow = main.getByTestId("calendar-chip-row");
    for (const word of ["Lună", "An", "Calendar", "Listă"]) await expect(chipRow.getByText(word, { exact: true })).toBeVisible();
    const chipBox = await chipRow.boundingBox();
    expect(chipBox?.y ?? 0).toBeGreaterThanOrEqual((rowBox?.y ?? 0) + (rowBox?.height ?? 0) - 1);
    await expect(page.locator("#calendar-title")).toHaveText(/\d{4}/);

    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(overflow).toBeLessThanOrEqual(0);
  });

  // `DECISIONS.md` §157: a real tap at the switch's centre — the footer's fold once painted over it.
  test("switches to the dark scheme from the footer's corner, by a tap", async ({ page }) => {
    await page.goto("/ro/evenimente");
    const toggle = page.getByRole("button", { name: "Temă întunecată" });
    await expect(toggle).toBeEnabled();
    await toggle.click();
    // MUI marks the scheme with a valueless attribute: data-dark="", data-light="".
    await expect(page.locator("html")).toHaveAttribute("data-dark", "");
    await expect(page.getByRole("button", { name: "Temă luminoasă" })).toBeVisible();
  });

  test("shows every seeded event with its date and meeting point as text", async ({ page }) => {
    await page.goto("/ro/evenimente");
    // Folded or not, they are text: with more than four cards a phone folds them all (§78), which
    // another spec's events — `listing-cards.spec.ts`'s series among them — can make true for a moment.
    // Every card's own text is read below, not one by heading, so `cardOnListing`
    // (`support/fold.ts`) does not fit — every fold must open.
    await page.evaluate(() => document.querySelectorAll("details").forEach((details) => (details.open = true)));

    // Criterion 2 and BR-REQ-070-03 criterion 2: facts as text, not styling or an image.
    const body = await page.locator("body").innerText();
    // The seeded meeting points, as words on the page.
    expect(body).toContain("Tâmpa");
    // A Romanian date with its weekday, formatted in the event's timezone — capitalised where
    // it starts the facts, the month abbreviated (§349).
    expect(body).toMatch(/(Luni|Marți|Miercuri|Joi|Vineri|Sâmbătă|Duminică), \d{1,2} [\w.]+ \d{4}/);
    // A start time, not only a date.
    expect(body).toMatch(/\b\d{2}:\d{2}\b/);
  });

  /**
   * BR-REQ-041-01 criterion 12 (§166; the owner: "there is flickering when changing
   * calendars!").
   *
   * The flicker had two halves. The arrows and the pills were plain anchors, so a month
   * change was a *document* navigation: the browser threw the page away and painted white
   * before the next one arrived. And the whole page was one server render, so nothing could
   * appear until the month's query had answered.
   *
   * §166 answered the second half with a streamed region and a skeleton; since §413 the
   * calendar page streams nothing — its month is read from the public cache (§333), awaited
   * once, and sent in the first HTML, because a streamed region is revealed by a script and
   * the filter panel above it must work without one. What still stands is the first half: a
   * month change is a soft navigation that keeps the page on screen until the next month is
   * ready, so the controls must not move a pixel across it — the difference between a soft
   * navigation and a document one, measured — and the grid that comes back must be the same
   * width as the one that left.
   *
   * Every measurement here is taken **after the page has settled**, and that is load-bearing
   * (§167). Written without it the test compared a render with itself: `toBeVisible()` on the
   * grid passes on the first poll because a soft navigation keeps the old grid mounted. The
   * waits below — the month in the address and the title, and no `role="status"` under
   * `main` (none is expected any more; the wait keeps the test honest should a loading state
   * ever come back) — are what give the geometry assertions teeth.
   */
  test("changes month without moving the controls or reflowing the grid", async ({ page }) => {
    await page.goto("/ro/calendar");
    const main = page.locator("#main");
    await expect(main.getByRole("table")).toBeVisible();
    // No loading state on screen (§413 streams none): one would be measured as the page's
    // layout and the swap after the click read as a reflow that is not there.
    await expect(main.locator('[role="status"]')).toHaveCount(0);

    const next = main.getByRole("link", { name: "Luna următoare" });
    const titleBefore = await page.locator("#calendar-title").innerText();
    const controlBefore = await next.boundingBox();
    const gridBefore = await main.getByRole("table").boundingBox();
    // A real href, still, with the period in its path (§574): the soft navigation is an
    // enhancement of the link and never a replacement for it.
    expect(await next.getAttribute("href")).toMatch(/\/ro\/calendar\/\d{4}-\d{2}$/);

    await next.click();
    // The navigation actually happened, and the month actually moved. Without these two the
    // assertions below would all pass against the pre-click DOM.
    await expect(page).toHaveURL(/\/ro\/calendar\/\d{4}-\d{2}$/);
    await expect(page.locator("#calendar-title")).not.toHaveText(titleBefore);
    await expect(main.getByRole("table")).toBeVisible();
    await expect(main.locator('[role="status"]')).toHaveCount(0);

    const controlAfter = await main.getByRole("link", { name: "Luna următoare" }).boundingBox();
    expect(Math.abs((controlAfter?.y ?? -1) - (controlBefore?.y ?? 0))).toBeLessThanOrEqual(2);
    expect(Math.abs((controlAfter?.x ?? -1) - (controlBefore?.x ?? 0))).toBeLessThanOrEqual(2);

    const gridAfter = await main.getByRole("table").boundingBox();
    expect(Math.abs((gridAfter?.width ?? -1) - (gridBefore?.width ?? 0))).toBeLessThanOrEqual(1);

    // Criterion 1 still holds after the month change.
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(overflow).toBeLessThanOrEqual(0);
  });

  /**
   * The same criterion, made independent of the day it runs (§575, amending §413). The test above
   * steps from this month to the next, so it only sees the «Filtre» slot change when one of the two
   * months happens to offer nothing — as on 2026-09-30, when September's one remaining event had
   * nothing to choose between and October did: the arrows moved 44 px on a phone, 60 on a desktop.
   * Here the month with nothing to offer is fixed (a January two years back, which only a seed of
   * the past could fill), and its slot must hold the panel's box, unseen, so the month's arrows sit
   * at the height they sit at on the calendar's own month, whichever of the two states that one is in.
   */
  test("holds the filter slot's box in a month with nothing to offer, so the controls do not move", async ({ page }) => {
    // The club's year, not the machine's: in the last two hours of 31 December a server in UTC is still a year behind, and the calendar
    // opens two years either way of the club's.
    const empty = `${Number(todayInBrasov().slice(0, 4)) - 2}-01`;
    // The month's own path, the address every arrow and select now builds; the old `?month=` is only redirected there.
    await page.goto(`/ro/calendar/${empty}`);
    const main = page.locator("#main");
    const slot = main.getByTestId("calendar-filter-slot");
    await expect(slot).toHaveAttribute("data-held", "true");
    // Held, not offered: nothing to see, press or read out…
    await expect(slot.getByTestId("listing-filters")).toBeHidden();
    // …but the box of a closed panel, the 44-pixel «Filtre» target.
    expect((await slot.boundingBox())?.height ?? 0).toBeGreaterThanOrEqual(44);
    const heldArrow = await main.getByRole("link", { name: "Luna următoare" }).boundingBox();

    await page.goto("/ro/calendar");
    await expect(main.getByRole("table")).toBeVisible();
    const arrow = await main.getByRole("link", { name: "Luna următoare" }).boundingBox();
    expect(Math.abs((arrow?.y ?? -1) - (heldArrow?.y ?? 0))).toBeLessThanOrEqual(2);
  });

  test("gives every event link a tap target of at least 44 by 44 pixels", async ({ page }) => {
    await page.goto("/ro/evenimente");
    // The past-events fold (§267) is closed, and a link in a closed fold measures 0×0 and is not a
    // tap target yet ("Other events" folded too until §470). Open every fold, so the links are
    // measured as a reader would see them — every title on the page, not one by heading, so
    // `cardOnListing` (`support/fold.ts`) does not fit.
    await page.evaluate(() => document.querySelectorAll("details").forEach((details) => (details.open = true)));

    // Criterion 6. Every card's title is its link (§366; no card is one whole link any more) — 44
    // pixels tall at either width — and so is its door (§319) and its place's map link. This
    // measures the boxes; that nothing later on the card covers part of one, which a box's own
    // height cannot show, is pressed at its edges in `listing-cards.spec.ts`.
    const titles = page.locator("main ul > li h2 a");
    expect(await titles.count()).toBeGreaterThan(0);
    for (let i = 0; i < (await titles.count()); i += 1) {
      const box = await titles.nth(i).boundingBox();
      if (!box) continue;
      expect.soft(roundToTenth(box.height), `title link ${i} height`).toBeGreaterThanOrEqual(44);
    }
    const links = page.locator("main a");
    const count = await links.count();
    expect(count).toBeGreaterThan(0);

    /*
      44 on a phone, which is the design target and where a finger is the pointer; 24 — WCAG
      2.2's own minimum — on a desktop, where it is not (§175).

      The criterion is about the *event* links, and those are the cards' titles and doors: 44 at
      either width, and this loop exists to catch a redesign that shrinks one to a text link.
      What sits beside them on the listing is the calendar and share row, and eight
      finger-sized pills across a desktop page were the loudest thing on it — the owner:
      "aceste butoane sunt mult prea mari", "these buttons must be smaller as well".
    */
    const minimum = test.info().project.name === "mobile" ? 44 : 24;
    for (let i = 0; i < count; i += 1) {
      const box = await links.nth(i).boundingBox();
      if (!box) continue; // not rendered, e.g. visually hidden
      expect.soft(roundToTenth(box.height), `link ${i} height`).toBeGreaterThanOrEqual(minimum);
    }
  });
});

test.describe("BR-REQ-041-01 the event detail page on a phone", () => {
  test("renders the facts without horizontal scrolling", async ({ page }) => {
    await page.goto("/ro/evenimente/tura-pe-tampa");

    const overflow = await page.evaluate(() => ({
      documentWidth: document.documentElement.scrollWidth,
      viewportWidth: document.documentElement.clientWidth,
    }));
    expect(overflow.documentWidth).toBeLessThanOrEqual(overflow.viewportWidth);

    const body = await page.locator("body").innerText();
    // Three lines — when, where, the route — since `DECISIONS.md` §73 grouped the facts.
    for (const fact of ["Când", "Unde", "Traseu", " km"]) {
      expect(body).toContain(fact);
    }
  });

  /**
   * `DECISIONS.md` §356 — the owner, of the bulleted facts §168 had made: "better grouped …
   * distance, difficulty, elevation should be on the same line", and "these need to be pills".
   * Read on both projects: 320 pixels, where the question sits over its answer, and a desktop.
   */
  test("draws the route as one row of pills, the cost as its own, «când» on one line", async ({ page }) => {
    await page.goto("/ro/evenimente/tura-pe-tampa");
    const facts = page.getByTestId("event-facts");
    const value = (label: string) => facts.locator("dt", { hasText: new RegExp(`^${label}$`) }).locator("xpath=following-sibling::dd[1]");

    // No bullets and no list: pills and lines.
    // The weather block (§416) draws its three hours as list items inside the facts; those are not bullets.
    await expect(facts.locator("li:not([data-testid=\"weather-hour\"])")).toHaveCount(0);
    await expect(facts).not.toContainText("•");

    // The seeded Tâmpa run — 14 km, 600 m of climb, moderate, on trail — as four pills, in order:
    // surface, difficulty, distance, elevation (§366, amended §375 — the owner, 2026-09-24: "The
    // order of this should be: terrain type, difficulty, distance, elevation").
    // The difficulty pill's visible «Mediu» (the band alone beside the gauge, §566) is followed by the screen reader's own words
    // (`route-pills.ts` `srLabel`, §526), so the regex anchors on the visible words rather than
    // comparing the element's whole text.
    await expect(value("Traseu").locator(".MuiChip-root")).toHaveText(["Trail", /^Mediu(?:Dificultate: .+)?$/, "14 km", "600 m D+"]);
    // Free, in a row of its own rather than among the route's pills.
    await expect(value("Cost").locator(".MuiChip-root")).toHaveText(["Gratuit"]);
    await expect(value("Traseu")).not.toContainText("Gratuit");

    // «Când»: the weekday's date and the time, no «începe la», on one line at 320 px too.
    const when = value("Când");
    await expect(when).toHaveText(/^(Luni|Marți|Miercuri|Joi|Vineri|Sâmbătă|Duminică), \d{1,2} [\w.]+ \d{4}·\d{2}:\d{2}$/);
    const lineHeight = await when.evaluate((element) => parseFloat(getComputedStyle(element).lineHeight));
    expect((await when.boundingBox())?.height ?? Infinity).toBeLessThan(lineHeight * 1.5);
    // A clock in front of the time (§366), the row glyph's size, as the listing cards have it: the
    // one glyph in the answer, the row's own being in its label. Found by place, because MUI names
    // its icons (`data-testid="ScheduleIcon"`) only outside a production build, and this suite runs
    // one; `event-facts-pills.test.ts` checks the name.
    const clock = when.locator("svg");
    await expect(clock).toHaveCount(1);
    expect(Math.round((await clock.boundingBox())?.width ?? 0)).toBe(20);

    // Every row's glyph the same size, whichever question it answers.
    const glyphs = await facts.locator("dt svg").evaluateAll((svgs) => svgs.map((svg) => Math.round(svg.getBoundingClientRect().width)));
    expect(glyphs.length).toBeGreaterThanOrEqual(4);
    expect(new Set(glyphs)).toEqual(new Set([20]));

    // Still nothing wider than the phone.
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
  });

  /**
   * §556 — the second review of 2026-09-29: every group run's page says the essential safety rules
   * the optional declaration names, inside «Condiții de participare», in both languages; a race's
   * page keeps its own rules and shows none of them.
   */
  test("says a group run's safety rules inside «Condiții de participare», and none on a race", async ({ page }) => {
    await page.goto("/ro/evenimente/tura-pe-tampa");
    const conditions = page.getByTestId("conditions-fold");
    const rules = conditions.getByTestId("group-run-safety-rules");
    await expect(rules).toBeHidden();
    await openFold(conditions);
    await expect(rules.getByRole("heading", { level: 3, name: "Reguli de siguranță", exact: true })).toBeVisible();
    await expect(rules.locator("li")).toHaveCount(7);
    await expect(rules).toContainText("nu este un serviciu de ghidaj montan");
    await expect(rules).toContainText("Alergi doar dacă, din câte știi, sănătatea ta îți permite.");
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);

    await page.goto("/en/events/tampa-trail");
    await openFold(page.getByTestId("conditions-fold"));
    await expect(page.getByTestId("group-run-safety-rules").getByRole("heading", { level: 3, name: "Safety rules", exact: true })).toBeVisible();

    await page.goto("/ro/evenimente/crosul-aniversar-brasov-runners");
    await expect(page.getByTestId("conditions-fold")).toBeAttached();
    await expect(page.getByTestId("group-run-safety-rules")).toHaveCount(0);
  });

  test("carries a parseable SportsEvent block naming the club as organizer", async ({ page }) => {
    await page.goto("/ro/evenimente/tura-pe-tampa");

    // BR-REQ-052-02 criterion 7: parse the emitted JSON-LD rather than assert on markup.
    const raw = await page.locator('script[type="application/ld+json"]').first().innerText();
    const data = JSON.parse(raw);

    expect(data["@type"]).toBe("SportsEvent");
    expect(data.organizer["@id"]).toContain("#organization");
    expect(data.location.address["@type"]).toBe("PostalAddress");
    // Criterion 2: the offset, not a bare Z.
    expect(data.startDate).toMatch(/[+-]\d{2}:\d{2}$/);
  });
});

test.describe("BR-REQ-040-02 no cross-locale fallback", () => {
  test("serves the English event page in English, not Romanian", async ({ page }) => {
    // Every event is published in both languages. The rule this guards is not "English 404s"
    // — it is that a locale never borrows the other language's words. The integration suite
    // covers the Draft case, which needs a draft translation to exist.
    const response = await page.goto("/en/events/tampa-trail");
    expect(response?.status()).toBe(200);

    const body = await page.locator("body").innerText();
    expect(body).toContain("Tâmpa trail run");
    expect(body).not.toContain("Tură pe Tâmpa");
    // The excerpt is a translation and must be the English one.
    expect(body).toContain("Up Tâmpa and back");
    expect(body).not.toContain("Urcare pe Tâmpa");

    /*
      The meeting point is deliberately NOT translated: it is one value for the whole event
      (`DECISIONS.md` §36), so the English page shows the club's own words for its own places.
      That is the accepted trade for not entering every event's place twice, and it is asserted
      here so nobody "fixes" it back into two columns by accident.

      The cost and the difficulty used to be asserted the same way and no longer are: §43
      narrowed §36 by making them closed sets, so they render in the reader's own language. A
      place name cannot be translated; "Gratuit" always could be.
    */
    expect(body).toContain("Stația de telecabină Tâmpa");
    expect(body).toContain("Free");
    expect(body).not.toContain("Gratuit");
  });

  test("does not show the Romanian event in the English listing", async ({ page }) => {
    await page.goto("/en/events");
    const body = await page.locator("body").innerText();
    expect(body).not.toContain("Tură pe Tâmpa");
  });

  test("serves each locale at its own slug", async ({ page }) => {
    // The slugs genuinely differ, so a URL built by swapping the locale prefix does not
    // resolve. This is the failure BR-REQ-040-01 criterion 5 exists to prevent.
    expect((await page.goto("/en/events/tura-pe-tampa"))?.status()).toBe(404);
    expect((await page.goto("/ro/evenimente/tampa-trail"))?.status()).toBe(404);
  });

  test("returns 404 for an unknown slug rather than redirecting", async ({ page }) => {
    const response = await page.goto("/ro/evenimente/nu-exista-acest-eveniment");
    expect(response?.status()).toBe(404);
  });
});

/**
 * The featured event, which is what the landing page leads with.
 *
 * The listing is the landing page, so this is shared chrome: a fixed width here breaks a
 * 320px phone, which has already happened once with the header lockup (BR-REQ-041-01
 * criterion 1).
 */
test.describe("BR-REQ-011-01 the featured event leads the landing page", () => {
  test("shows the featured race as the first card, with both of its times", async ({ page }) => {
    await page.goto("/ro/evenimente");

    // A card since §470, still a region named by its title. Its frame says "the lead" (the owner, 2026-10-16: no chip,
    // «îmi e suficient acel border»), so «Alergarea principală» is no chip: it is visually hidden in the title's heading,
    // which is why the region's name begins with it.
    const hero = page.getByRole("region", { name: /Crosul aniversar/ });
    await expect(hero).toBeVisible();
    await expect(hero).toHaveAccessibleName(/^Alergarea principală: .*Crosul aniversar/);
    await expect(hero.locator(".MuiChip-root").filter({ hasText: "Alergarea principală" })).toHaveCount(0);

    const heroText = await hero.innerText();
    // A race has two times, each named: the gathering and the gun.
    expect(heroText).toContain("(start eveniment)");
    expect(heroText).toContain("(start cursă)");
    // The seeded race is a placeholder and says so, in the text a visitor reads first.
    expect(heroText).toContain("EXEMPLU");
  });

  test("draws the featured event once, as the first card of the one grid, as wide as the others", async ({ page }) => {
    await page.goto("/ro/evenimente");

    const titles = await page.locator("main ul li h2").allInnerTexts();
    expect(titles.filter((title) => title.includes("Crosul aniversar"))).toHaveLength(1);
    // The first `<li>` of the grid the other cards are in (§470; the owner: "vreau doar sa fie primul").
    const cards = page.locator('[data-testid="listing-cards"] > li');
    await expect(cards.first()).toHaveAttribute("data-featured", "true");
    await expect(cards.first().locator("h2")).toContainText("Crosul aniversar");
    // "toate cardurile trebuie sa aiba aceeasi latime": every card of the grid as wide as the lead.
    const lead = await cards.first().boundingBox();
    for (let i = 1; i < (await cards.count()); i += 1) {
      const box = await cards.nth(i).boundingBox();
      expect(Math.abs((box?.width ?? 0) - (lead?.width ?? -1)), `card ${i} width`).toBeLessThanOrEqual(1);
    }
  });

  test("still fits a 320px viewport with the hero on the page", async ({ page }) => {
    await page.goto("/ro/evenimente");

    const overflow = await page.evaluate(() => ({
      documentWidth: document.documentElement.scrollWidth,
      viewportWidth: document.documentElement.clientWidth,
    }));
    expect(overflow.documentWidth).toBeLessThanOrEqual(overflow.viewportWidth);
  });
});

/**
 * BR-REQ-040-01 criterion 5 — the language switcher lands on the corresponding localized page.
 *
 * The header is shared chrome, so this runs at 320px as well as on the desktop project. The
 * switch that matters is the one on an event page: the two locales have different slugs, and a
 * switcher that swapped the prefix would 404.
 */
test.describe("BR-REQ-040-01 the language switcher", () => {
  test("is on every page, with the current language marked", async ({ page }) => {
    // In the header from `sm` up and in the footer's corner on a phone since §262 — this asks
    // that exactly one exists and works, wherever the width puts it.
    await page.goto("/ro/evenimente");

    const switcher = page.getByRole("navigation", { name: "Limbă" });
    await expect(switcher).toBeVisible();
    // Romanian is the default and this is a Romanian URL, so RO is stated rather than offered.
    await expect(switcher.getByRole("link", { name: "English" })).toBeVisible();
    await expect(switcher.getByRole("link", { name: "Română" })).toHaveCount(0);
  });

  test("switches an event page to the other language's own slug", async ({ page }) => {
    await page.goto("/ro/evenimente/tura-pe-tampa");

    await page.getByRole("link", { name: "English" }).click();

    await expect(page).toHaveURL(/\/en\/events\/tampa-trail$/);
    const body = await page.locator("body").innerText();
    expect(body).toContain("Tâmpa trail run");
    expect(body).not.toContain("Tură pe Tâmpa");
  });

  test("switches back, and the listing too", async ({ page }) => {
    await page.goto("/en/events/tampa-trail");
    await page.getByRole("link", { name: "Română" }).click();
    await expect(page).toHaveURL(/\/ro\/evenimente\/tura-pe-tampa$/);

    await page.goto("/ro/evenimente");
    await page.getByRole("link", { name: "English" }).click();
    await expect(page).toHaveURL(/\/en\/events$/);
  });

  test("does not push the header past a 320px viewport, and keeps it to one row", async ({ page }) => {
    await page.goto("/ro/evenimente", { waitUntil: "networkidle" });

    const header = page.locator("header");
    await expect(header).toBeVisible();
    const overflow = await page.evaluate(() => ({
      documentWidth: document.documentElement.scrollWidth,
      viewportWidth: document.documentElement.clientWidth,
    }));
    expect(overflow.documentWidth).toBeLessThanOrEqual(overflow.viewportWidth);

    /*
      One row at every width (the owner, 2026-09-17: "on mobile the logo and the navbar must fit
      on the same row"). The logo and the sections share a line, so the header is one tap target
      tall plus its padding — never a second row under the lockup.

      **The language switcher is on that line from `sm` up and in the footer's bottom-right
      corner on a phone** (§262): its 46 pixels were the difference between "Contact" being on
      the row and being in the ☰ menu, and the owner asked for all three sections. So the
      assertion is where it is, not that it is anywhere in particular — and on a phone that is
      the bottom bar, which this checks by its own centre rather than the header's.
    */
    const logo = page.getByRole("link", { name: "Brașov Runners" }).first();
    const language = page.getByRole("navigation", { name: "Limbă" });
    const nav = page.getByRole("navigation", { name: "Navigare principală" });
    const [logoBox, languageBox, navBox] = await Promise.all([
      logo.boundingBox(),
      language.boundingBox(),
      nav.boundingBox(),
    ]);
    const centre = (box: { y: number; height: number } | null) => (box ? box.y + box.height / 2 : NaN);
    expect(Math.abs(centre(logoBox) - centre(navBox))).toBeLessThan(8);

    const inHeader = (await page.locator("header").getByRole("navigation", { name: "Limbă" }).count()) === 1;
    if (inHeader) {
      expect(Math.abs(centre(logoBox) - centre(languageBox))).toBeLessThan(8);
    } else {
      // On the footer's bar, centred in it. A phone's footer is one row since §372 — the switch,
      // the summary, "GDPR", the marks, a rule and the two flags (§378, §385, footer.spec.ts) — so the
      // language's centre is the bar's.
      const barBox = await page.locator("footer").boundingBox();
      expect(Math.abs(centre(languageBox) - centre(barBox))).toBeLessThan(4);
      await expect(page.locator("footer").getByRole("navigation", { name: "Limbă" })).toHaveCount(1);
    }
    // Less than two tap targets tall: the two-row header this replaced was 112px.
    const headerBox = await header.boundingBox();
    expect(headerBox?.height ?? 999).toBeLessThan(88);
  });

  test("carries navigation that marks the section you are in", async ({ page }) => {
    // Network idle, so the nav has measured and folded what does not fit: at 320px that is
    // every section, behind the "Meniu" button; on a desktop the entries are on the row.
    await page.goto("/ro/evenimente/tura-pe-tampa", { waitUntil: "networkidle" });

    // The signpost an event page had none of: before this, the only way back to the listing
    // was the logo, which is a convention rather than something a visitor reads.
    const nav = page.getByRole("navigation", { name: "Navigare principală" });
    const events = nav.getByRole("link", { name: "Alergări" });
    const menu = nav.getByRole("button", { name: "Meniu" });
    // `.first()`: on a wide screen with a few standing pages both can be visible at once.
    await expect(events.or(menu).first()).toBeVisible();

    // Marked current on a page *inside* the section, not only on its index — on the row, or
    // on the folded entry, which stays in the DOM (SiteNav).
    await expect(nav.locator("[aria-current='page']")).toHaveCount(1);

    // BR-REQ-041-01 criterion 6, on the control every page now carries — the entry itself, or
    // the menu button and the item behind it when the row is too narrow for the entry.
    const control = (await events.isVisible()) ? events : menu;
    const box = await control.boundingBox();
    expect(roundToTenth(box?.height ?? 0)).toBeGreaterThanOrEqual(44);

    if (await events.isVisible()) {
      await events.click();
    } else {
      await menu.click();
      const item = page.getByRole("menuitem", { name: "Alergări" });
      // Polled: the menu grows in, and a box read mid-animation is the scaled-down one.
      await expect
        .poll(async () => roundToTenth((await item.boundingBox())?.height ?? 0))
        .toBeGreaterThanOrEqual(44);
      await item.click();
    }
    await expect(page).toHaveURL(/\/ro\/evenimente$/);
  });

  test("offers a skip link before the header", async ({ page }) => {
    await page.goto("/ro/evenimente");

    // Focusing the first tabbable element must reach it: hidden off-screen, never display:none,
    // or it leaves the tab order and the whole point is lost.
    await page.keyboard.press("Tab");
    const skip = page.getByRole("link", { name: "Sari la conținut" });
    await expect(skip).toBeFocused();
    await expect(page.locator("#main")).toHaveCount(1);
  });
});
