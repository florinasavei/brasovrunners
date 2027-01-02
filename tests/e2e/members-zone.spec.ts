import { expect, test, type Page, type Route } from "@playwright/test";
import { ahead, dmy, todayInBrasov, yearsBefore } from "./support/dates";
import { hydrated, signIn } from "./support/featured-event";
import { openFold } from "./support/fold";
import { expectWholeLabels } from "./support/whole-labels";

/**
 * §731 — the current tab's box is inside the row's box (the row scrolls sideways, so a tab past the edge is
 * cut off), on the 320-px phone and on desktop alike.
 */
async function expectCurrentInRow(page: Page, row = page.getByTestId("members-tabs").locator("nav")) {
  // The row scrolls its current entry into view once hydrated (`SubNavCurrent`), so it is polled.
  await expect
    .poll(async () => {
      const box = await row.boundingBox();
      const current = await row.locator('a[aria-current="page"]').boundingBox();
      if (!box || !current) return "missing";
      return current.x >= box.x - 0.5 && current.x + current.width <= box.x + box.width + 0.5 ? "in view" : `out: ${current.x}..${current.x + current.width} of ${box.x}..${box.x + box.width}`;
    })
    .toBe("in view");
}

/**
 * §524 — a club member signs in through the development switcher's «Dev Member», lands on the
 * members' zone with the club's words and the next runs, and is sent back there from `/admin`: the
 * backoffice is not theirs. (`signIn` in the support file waits for `/admin`, which a member never
 * reaches, so the member signs in here.) §1190: the zone opens on its first tab, «Antrenamente», and the club's runs are the second,
 * «Alergări de grup». The open «Cine vine» under the next run, with real answers, is `rsvp.spec.ts` («§715 …»): it makes the run and the
 * answers.
 */
test.describe("§524 the members' zone", () => {
  test("a member lands on the zone and /admin sends them back to it", async ({ page, browser }) => {
    await page.goto("/ro/autentificare?to=members");
    await page.getByRole("button", { name: /Dev Member/ }).click();
    await expect(page).toHaveURL(/\/ro\/zona-membri$/, { timeout: 30_000 });
    await hydrated(page);

    await expect(page.getByRole("heading", { level: 1, name: "Zona membrilor" })).toBeVisible();
    await expect(page.getByTestId("members-greeting")).toContainText("Dev Member");
    await expect(page.getByTestId("members-backoffice")).toHaveCount(0);

    // The tabs in the owner's order (§1190), each at an address of its own, the zone's own drawing the first;
    // «Magazin» is drawn only once the privacy notice in force names the shop (BR-REQ-053-01).
    const tabs = page.getByTestId("members-tabs");
    // Below `sm` a tab says its short word (§731), so the names are matched by their first word.
    const codes = tabs.getByRole("link", { name: /^Coduri/ });
    const runs = tabs.getByRole("link", { name: "Alergări de grup", exact: true });
    await expect(tabs.getByRole("link", { name: /^Antrenamente/ })).toHaveAttribute("aria-current", "page");
    await expect(page.getByTestId("my-calendar")).toBeVisible();
    await expect(codes).toBeVisible();
    await expectCurrentInRow(page);
    // Six entries («Antrenamente» and «Curse» since §1162, while the notice names them; «Setări» since §1191; «Antrenor» is no member's), and on the phone the codes link's accessible name is exactly the short word.
    await expect(tabs.getByRole("link")).toHaveCount(6);
    await expect(tabs.getByRole("link").nth(0)).toHaveText(/^Antrenamente/);
    await expect(tabs.getByRole("link").nth(1)).toHaveText(/^Alergări de grup/);
    await expect(tabs.getByRole("link").nth(2)).toHaveText(/^Curse/);
    await expect(tabs.getByRole("link").nth(3)).toHaveText(/^Coduri/);
    await expect(tabs.getByRole("link").nth(4)).toHaveText(/^Magazin/);
    await expect(tabs.getByRole("link").nth(5)).toHaveText(/^Setări/);
    if (test.info().project.name !== "desktop") {
      await expect(tabs.getByRole("link", { name: "Coduri", exact: true })).toBeVisible();
    }
    for (const name of [/^Coduri/, /^Alergări/]) {
      const box = await tabs.getByRole("link", { name }).boundingBox();
      expect(box?.height ?? 0).toBeGreaterThanOrEqual(44);
    }
    // The runs are a tab away: their section is there, and the codes' are not.
    await expect(page.getByTestId("members-upcoming")).toHaveCount(0);
    await runs.click();
    await expect(page).toHaveURL(/\/ro\/zona-membri\/alergari$/);
    await expect(runs).toHaveAttribute("aria-current", "page");
    await hydrated(page);
    await expectCurrentInRow(page);
    await expect(page.getByTestId("members-upcoming")).toBeVisible();
    await expect(page.getByTestId("members-codes").or(page.getByTestId("members-codes-empty"))).toHaveCount(0);
    // A card's «Cine vine» is never a fold here (with no run answered, there is none to draw).
    await expect(page.locator('[data-testid="members-upcoming"] details[data-testid="rsvp-who"]')).toHaveCount(0);
    await codes.click();
    await expect(page).toHaveURL(/\/ro\/zona-membri\/coduri$/);
    await expect(page.getByTestId("members-tabs").getByRole("link", { name: /^Coduri/ })).toHaveAttribute("aria-current", "page");
    await expect(page.getByTestId("members-upcoming")).toHaveCount(0);
    await expectCurrentInRow(page);
    await tabs.getByRole("link", { name: /^Magazin/ }).click();
    await expect(page).toHaveURL(/\/ro\/zona-membri\/magazin$/);
    await expect(page.getByTestId("members-tabs").getByRole("link", { name: /^Magazin/ })).toHaveAttribute("aria-current", "page");
    await expectCurrentInRow(page);
    // «Setări» (§1191): who sees each thing of theirs, every word whole, and the row's last tab in view.
    await tabs.getByRole("link", { name: /^Setări/ }).click();
    await expect(page).toHaveURL(/\/ro\/zona-membri\/setari$/);
    await expectCurrentInRow(page);
    // Their picture (§1196), their page, the races, the workouts, the plans, «Cine vine».
    await expect(page.getByTestId("seen-by")).toHaveCount(6);
    await expect(page.getByTestId("seen-workouts").getByTestId("seen-by")).toHaveText("Doar tu");
    await expectWholeLabels(page.locator("#main"));
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(1);
    await page.getByTestId("members-tabs").getByRole("link").nth(0).click();
    await expect(page).toHaveURL(/\/ro\/zona-membri\/antrenamente$/);
    await expect(page.getByTestId("training-empty").or(page.getByTestId("training-plan")).first()).toBeVisible();
    await expectCurrentInRow(page);
    // The month (§1177): a day pressed opens under it, by an address of its own; «Azi» brings today back.
    const calendar = page.getByTestId("my-calendar");
    const chosen = calendar.locator('td a[aria-current="true"]');
    await expect(chosen).toHaveAttribute("data-today", "true");
    // The day's own heading: a workout on it has one of its own, in its card.
    const day = page.getByTestId("my-day").getByRole("heading", { level: 2 });
    await expect(day).toHaveText(/^Azi · /);
    await calendar.getByRole("link", { name: "Luna următoare" }).click();
    await expect(page).toHaveURL(/\/ro\/zona-membri\/antrenamente\?day=\d{4}-\d{2}-01$/);
    await expect(chosen).toHaveText(/^1(?!\d)/);
    await expect(day).not.toHaveText(/^Azi · /);
    await calendar.getByRole("link", { name: "Azi", exact: true }).click();
    await expect(page).toHaveURL(/\/ro\/zona-membri\/antrenamente$/);
    await expect(chosen).toHaveAttribute("data-today", "true");
    // Seven days on one phone's width, each a finger's.
    const cell = await chosen.boundingBox();
    expect(Math.min(cell?.width ?? 0, cell?.height ?? 0)).toBeGreaterThanOrEqual(test.info().project.name === "desktop" ? 44 : 36);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(1);
    // The same days by the week and by the day (§1178), each at its own address; the month is one press back.
    const views = page.getByTestId("training-views");
    await views.getByRole("link", { name: "Săptămână", exact: true }).click();
    await expect(page).toHaveURL(/\/ro\/zona-membri\/antrenamente\?view=week$/);
    await expect(page.getByTestId("my-week-day")).toHaveCount(7);
    await expect(calendar).toHaveCount(0);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(1);
    await views.getByRole("link", { name: "Zi", exact: true }).click();
    await expect(page).toHaveURL(/\/ro\/zona-membri\/antrenamente\?view=day$/);
    await expect(day).toHaveText(/^Azi · /);
    await views.getByRole("link", { name: "Lună", exact: true }).click();
    await expect(page).toHaveURL(/\/ro\/zona-membri\/antrenamente$/);
    // A workout of their own (§1171): written as done, on its day, on the calendar and in «Evidența mea», then deleted — asked first.
    const run = `Tura e2e ${test.info().project.name}`;
    await page.getByTestId("my-day").getByRole("link", { name: "Adaugă un antrenament", exact: true }).click();
    await expect(page).toHaveURL(/\/ro\/zona-membri\/antrenamente\/al-meu\?day=/);
    await hydrated(page);
    await expectWholeLabels(page.locator("#main"));
    await page.getByLabel("Kilometri (opțional)").fill("8,2");
    // The time in its own boxes, none of them guessed at (§1178).
    await page.getByLabel("Minute", { exact: true }).fill("45");
    await page.getByLabel("Titlu (opțional)").fill(run);
    // No signal: nothing is lost, and the page says why.
    const noSignal = (route: Route) => (route.request().method() === "POST" ? route.abort() : route.continue());
    await page.route("**/al-meu**", noSignal);
    await page.getByRole("button", { name: "Salvează antrenamentul" }).click();
    await expect(page.getByTestId("form-refusal")).toHaveText(/pare că nu ai semnal/);
    await expect(page.getByLabel("Titlu (opțional)")).toHaveValue(run);
    await page.unroute("**/al-meu**", noSignal);
    await page.getByRole("button", { name: "Salvează antrenamentul" }).click();
    await expect(page.getByTestId("training-outcome")).toHaveText(/Am salvat antrenamentul/);
    const workout = page.getByTestId("training-workout").filter({ hasText: run });
    await expect(workout.getByTestId("training-ran")).toHaveText("8,2 km · 45 min · 5:29/km");
    await expect(chosen).toHaveAccessibleName(new RegExp(`${run}, 8,2 km, Făcut`));
    // Drawn once anything was run; the other project adds to the same member's kilometres, so no figure is asked.
    await expect(page.getByTestId("my-record-chart")).toBeVisible();
    // The week beside the month has arrows of its own (§1181): the phone's month is far above it.
    const week = page.getByTestId("my-week");
    const dates = await week.getByTestId("my-week-dates").innerText();
    await week.getByRole("link", { name: "Săptămâna următoare" }).click();
    await expect(week.getByTestId("my-week-dates")).not.toHaveText(dates);
    await week.getByRole("link", { name: "Săptămâna dinainte" }).click();
    await expect(week.getByTestId("my-week-dates")).toHaveText(dates);
    // Shared, the whole workout is in its link: whoever opens it signs in, comes back to it and finds the boxes filled, for them to save.
    await page.evaluate(() => {
      const kept = (words: string) => {
        document.documentElement.dataset.shared = words;
        return Promise.resolve();
      };
      Object.defineProperty(navigator, "share", { configurable: true, value: (data: ShareData) => kept(`${data.text}\n${data.url}`) });
      Object.defineProperty(navigator, "clipboard", { configurable: true, value: { writeText: kept } });
    });
    await workout.getByTestId("send").click();
    await expect(page.locator("html")).toHaveAttribute("data-shared", new RegExp(`^${run}\\n[^]+Pune-l și la tine:\\nhttp\\S+$`));
    const link = (await page.locator("html").getAttribute("data-shared"))?.split("\n").at(-1) ?? "";
    // And the link stands under the button, all of it selected at a touch (§1189).
    const shared = workout.getByTestId("send-link");
    await expect(shared).toHaveValue(link);
    await shared.focus();
    expect(await shared.evaluate((box: HTMLInputElement) => [box.selectionStart, box.selectionEnd])).toEqual([0, link.length]);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(1);
    const theirs = await (await browser.newContext({ locale: "ro-RO" })).newPage();
    await theirs.goto(link);
    await expect(theirs).toHaveURL(/\/ro\/autentificare\?/);
    await theirs.getByRole("button", { name: /Dev Administrator/ }).click();
    await expect(theirs).toHaveURL(link);
    await expect(theirs.getByTestId("workout-sent")).toBeVisible();
    await expect(theirs.getByLabel("Titlu (opțional)")).toHaveValue(run);
    await theirs.context().close();
    // Its pen opens the boxes where it stands, in the reader's eye; «Renunță» puts the card back, and the fold under them deletes it.
    const editing = page.getByTestId("own-workout-editing");
    await workout.getByRole("link", { name: `Schimbă: ${run}` }).click();
    await expect(editing).toBeInViewport();
    await expect(editing.getByLabel("Titlu (opțional)")).toHaveValue(run);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(1);
    await editing.getByRole("link", { name: "Renunță" }).click();
    await expect(editing).toHaveCount(0);
    // Put back among those to run, its card asks «Cum a fost?», in boxes whose names read whole (§1185).
    await workout.getByRole("link", { name: `Schimbă: ${run}` }).click();
    await hydrated(page);
    await editing.getByLabel("Îl am de făcut").check();
    // What it is run on (§1189): a box for a run alone, then said on its card.
    const ground = editing.getByLabel("Pe ce alergi (opțional)");
    const kind = editing.getByLabel("Felul", { exact: true });
    await kind.selectOption({ label: "Sală, forță" });
    await expect(ground).toBeHidden();
    await kind.selectOption({ label: "Ușor" });
    await ground.selectOption({ label: "Trail" });
    await editing.getByRole("button", { name: "Salvează antrenamentul" }).click();
    await expect(page.getByTestId("training-outcome")).toHaveText(/Am salvat antrenamentul/);
    await expect(workout).toContainText("Trail · 8,2 km");
    await openFold(workout.getByTestId("training-log"));
    await expectWholeLabels(workout.getByTestId("training-log"));
    await workout.getByRole("link", { name: `Schimbă: ${run}` }).click();
    await page.getByTestId("own-workout-delete").locator("summary").click();
    await page.getByRole("button", { name: "Da, șterge-l" }).click();
    await expect(page.getByTestId("training-outcome")).toHaveText(/Am șters antrenamentul/);
    await expect(page.getByTestId("training-workout").filter({ hasText: run })).toHaveCount(0);
    // «Curse»: a race written, seen in the member's own list, kept to themselves, then deleted (§1162).
    await page.getByTestId("members-tabs").getByRole("link", { name: /^Curse/ }).click();
    await expect(page).toHaveURL(/\/ro\/zona-membri\/curse$/);
    await expectCurrentInRow(page);
    const race = `Cursa e2e ${test.info().project.name}`;
    await page.locator("summary", { hasText: "Adaugă o cursă" }).click();
    await expectWholeLabels(page.getByTestId("race-form"));
    await page.getByLabel("Numele cursei").fill(race);
    const raceDay = ahead("2028-05-02");
    await page.getByLabel("Ziua").fill(raceDay);
    await page.getByLabel("Kilometri", { exact: true }).fill("21,6");
    await page.getByRole("button", { name: "Salvează cursa" }).click();
    await expect(page.getByTestId("race-outcome")).toHaveText(/Am salvat cursa/);
    // A race is a line that opens (§1193).
    const card = page.getByTestId("own-race").filter({ hasText: race });
    const opened = card.locator("details").first();
    await expect(card).toContainText("O vezi doar tu");
    await hydrated(page);
    await openFold(opened);
    // «Publică» on the race itself (§1188): the press is the save, the page stays where it is, and the tick is there after a reload.
    const shown = card.getByTestId("race-public").getByRole("checkbox");
    await expect(shown).toHaveAccessibleName(new RegExp(`^Publică ?: ${race}$`));
    await shown.scrollIntoViewIfNeeded();
    const scrolled = await page.evaluate(() => window.scrollY);
    await shown.check();
    // By whom their page is open to just then: the runner's page has a spec of its own, on the same member.
    await expect(card).toContainText(/O văd ceilalți membri|O vede oricine/);
    expect(Math.abs((await page.evaluate(() => window.scrollY)) - scrolled)).toBeLessThanOrEqual(1);
    // «Cine unde merge» holds it then (§1192), closed until it is pressed.
    const common = page.getByTestId("common-race").filter({ hasText: race });
    await expect(common).toBeHidden();
    await openFold(page.getByTestId("races-common"));
    await openFold(common.locator("details").first());
    await expect(common).toContainText("Mergi și tu");
    // A day of the month opens its race and brings it into view, and does again after it was closed by hand (§1193).
    await page.goto(`/ro/zona-membri/curse?month=${raceDay.slice(0, 7)}`);
    await hydrated(page);
    const itsDay = page.getByTestId("races-month").getByRole("link", { name: new RegExp(race) });
    for (let press = 1; press <= 2; press += 1) {
      await expect(opened).not.toHaveAttribute("open");
      await itsDay.click();
      await expect(opened).toHaveAttribute("open");
      await expect(shown).toBeInViewport();
      await opened.locator("summary").first().click();
    }
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(1);
    await page.goto("/ro/zona-membri/curse");
    await hydrated(page);
    await openFold(opened);
    await expect(shown).toBeChecked();
    // With no signal it goes back to what is saved, and says why.
    const noSignalThere = (route: Route) => (route.request().method() === "POST" ? route.abort() : route.continue());
    await page.route("**/curse**", noSignalThere);
    await shown.click();
    await expect(card.getByRole("alert")).toHaveText(/pare că nu ai semnal/);
    await expect(shown).toBeChecked();
    await page.unroute("**/curse**", noSignalThere);
    await shown.uncheck();
    await expect(card).toContainText("O vezi doar tu");
    await expect(card.getByTestId("race-public")).not.toHaveAttribute("aria-busy", "true");
    await page.goto("/ro/zona-membri/curse?view=all");
    await expect(page.getByTestId("races-common")).not.toContainText(race);
    // «Azi» steps back to this month, whose number for today is read on its blue.
    await page.getByTestId("races-month").getByRole("link", { name: "Azi", exact: true }).click();
    await expect(page.getByTestId("races-month").locator("[data-today] > [data-day]")).toHaveCSS("color", /^rgb\(25\d, 25\d, 2\d\d\)$/);
    // Its day in the month has its cup, whole in a seventh of the phone (§1185), and it stands under the month too (§1188).
    await page.goto(`/ro/zona-membri/antrenamente?day=${raceDay}`);
    const onItsDay = chosen.locator('[data-state="race"]');
    await expect(onItsDay.first().locator("svg").first()).toBeVisible();
    await expect(chosen).toHaveAccessibleName(new RegExp(`${race}, 21,6 km, Cursă`));
    if (test.info().project.name !== "desktop") expect(await onItsDay.evaluateAll((all) => all.map((one) => one.scrollWidth - one.clientWidth).filter((over) => over > 0))).toEqual([]);
    await expect(page.getByTestId("my-wanted")).toContainText(race);
    await page.goto("/ro/zona-membri/curse");
    await openFold(opened);
    await card.getByRole("link", { name: `Schimbă ${race}` }).click();
    await page.getByRole("button", { name: "Șterge cursa" }).click();
    await expect(page.getByTestId("race-outcome")).toHaveText(/Am șters cursa/);
    await expect(page.getByTestId("own-race").filter({ hasText: race })).toHaveCount(0);
    // The coaches' tab is a 404 for a member, its address typed by hand.
    expect((await page.request.get("/ro/zona-membri/antrenor")).status()).toBe(404);

    // In English too, the zone's own address draws the first tab and the runs have their own (§1190).
    await page.goto("/en/members-area");
    await expect(page.getByTestId("members-tabs").getByRole("link", { name: /^Training/ })).toHaveAttribute("aria-current", "page");
    await page.goto("/en/members-area/runs");
    await expect(page.getByTestId("members-tabs").getByRole("link", { name: "Group runs", exact: true })).toHaveAttribute("aria-current", "page");

    await page.goto("/ro/admin");
    await expect(page).toHaveURL(/\/ro\/zona-membri$/);
  });
});

/**
 * §1193 — the editions of a race (the owner: «când definesc o cursă să pot alege din anii precedenți, ca să pot seta "ediții"»).
 */
test("§1193 a race run again is filled in from its last year, and the two stand side by side", async ({ page }) => {
  // Two runs write as the same member at once, so each has a race of its own.
  const race = `Crosul reluat ${test.info().project.name}-${Date.now().toString(36)}`;
  const last = yearsBefore(todayInBrasov(), 1);
  await page.goto("/ro/autentificare?to=members");
  await page.getByRole("button", { name: /Dev Member/ }).click();
  await expect(page).toHaveURL(/\/ro\/zona-membri$/, { timeout: 30_000 });
  const form = page.getByTestId("race-form");
  const save = async () => {
    await form.getByRole("button", { name: "Salvează cursa" }).click();
    await expect(page.getByTestId("race-outcome")).toHaveText(/Am salvat cursa/);
  };
  await page.goto("/ro/zona-membri/curse?past=1");
  await hydrated(page);
  await form.getByLabel("Numele cursei").fill(`${race} ${last.slice(0, 4)}`);
  await form.getByLabel("Ziua").fill(dmy(last));
  await form.getByLabel("Kilometri", { exact: true }).fill("10");
  for (const [box, value] of [["Minute", "50"], ["Secunde", "10"]]) await form.getByTestId("race-result").getByLabel(box, { exact: true }).fill(value);
  await save();

  await page.goto("/ro/zona-membri/curse?new=1");
  await page.getByLabel("Ai mai alergat-o?").selectOption({ label: `${race} · ${last.slice(0, 4)}` });
  await page.getByRole("button", { name: "Completează" }).click();
  await expect(page.getByTestId("race-last-time")).toContainText("50:10");
  await expect(form.getByLabel("Numele cursei")).toHaveValue(race);
  await expect(form.getByLabel("Kilometri", { exact: true })).toHaveValue("10");
  await expect(form.getByLabel("Ziua")).toHaveValue("");
  await hydrated(page);
  await form.getByLabel("Ziua").fill(dmy(ahead("2028-05-02")));
  await form.getByTestId("race-wanted").getByLabel("Minute", { exact: true }).fill("47");
  await save();

  const own = page.getByTestId("own-race").filter({ hasText: race });
  await expect(own.first()).toContainText("50:10. Obiectiv: cu 3:10 mai repede.");
  await openFold(page.getByTestId("races-editions"));
  const editions = page.getByTestId("race-editions").filter({ hasText: race });
  await expect(editions.getByRole("row")).toHaveCount(3);
  await expect(editions.getByRole("row").nth(1)).toContainText(/47:00[\s\S]*−3:10/);
  await expect(editions.getByRole("row").nth(2)).toContainText("50:10");
  // Whole on the narrowest phone: a card cuts what does not fit in it.
  expect(await editions.evaluate((card) => card.scrollWidth - card.clientWidth)).toBe(0);
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(1);

  for (const left of [1, 0]) {
    if (left === 0) await openFold(page.getByTestId("races-past"));
    await openFold(own.first().locator("details").first());
    await own.first().getByRole("link", { name: /^Schimbă / }).click();
    await page.getByRole("button", { name: "Șterge cursa" }).click();
    await expect(page.getByTestId("race-outcome")).toHaveText(/Am șters cursa/);
    await expect(own).toHaveCount(left);
  }
});

/**
 * §1177 — «Zona membrilor» in the header (the owner: «Când sunt logat vreau aici în header zona membrilor»). The public pages are one copy
 * for everybody, so the link is drawn by the page's own script from what the proxy told it: for whoever is signed in, on a page the
 * browser had kept from before too, and gone with the session — no page loaded again for it. A stranger's row never has it.
 */
test("§1177 the header leads whoever is signed in into the zone, and nobody else", async ({ page }) => {
  const link = page.getByTestId("nav-members-area");
  const nav = page.getByRole("navigation", { name: "Navigare principală" });
  await page.goto("/ro/evenimente");
  await hydrated(page);
  await expect(nav).toHaveAttribute("data-measured", "true");
  await expect(link).toHaveCount(0);

  await page.goto("/ro/autentificare?to=members");
  await page.getByRole("button", { name: /Dev Member/ }).click();
  await expect(page).toHaveURL(/\/ro\/zona-membri$/, { timeout: 30_000 });
  await expect(link).toBeVisible();
  await page.goto("/ro/evenimente");
  await expect(link).toBeVisible();
  await expect(link).toHaveAccessibleName("Zona membrilor");
  const box = await link.boundingBox();
  expect(Math.min(box?.width ?? 0, box?.height ?? 0)).toBeGreaterThanOrEqual(44);
  // Still one row at the narrowest phone, «Alergări» on it and nothing past the edge (§262).
  await page.setViewportSize({ width: 320, height: 720 });
  await expect(nav.getByRole("link", { name: "Alergări", exact: true })).toBeVisible();
  await expect(link).toBeVisible();
  const [row, mark] = [await nav.boundingBox(), await link.boundingBox()];
  expect(Math.abs((row?.y ?? 0) + (row?.height ?? 0) / 2 - ((mark?.y ?? 0) + (mark?.height ?? 0) / 2))).toBeLessThanOrEqual(4);
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(1);

  await link.click();
  await expect(page).toHaveURL(/\/ro\/zona-membri$/);
  await hydrated(page);
  await page.getByTestId("members-sign-out").getByRole("button").click();
  await expect(page).not.toHaveURL(/zona-membri/, { timeout: 30_000 });
  await expect(link).toHaveCount(0);
  await page.goto("/ro/evenimente");
  await hydrated(page);
  await expect(link).toHaveCount(0);
});

/**
 * §731 — the backoffice's own rows: on the 320-px phone the current entry of «Setări» (six entries, the last
 * one the widest) and of «Pagini» (grouped, with glyphs) is inside the row's box, scrolled there by
 * `SubNavCurrent` when the row is wider than the screen.
 */
test.describe("§731 the backoffice's rows keep the current entry in view", () => {
  for (const path of ["/ro/admin/settings/platform", "/ro/admin/settings/costs", "/ro/admin/pages/members", "/ro/admin/gallery/pictures"]) {
    test(`${path}`, async ({ page }) => {
      await signIn(page, "Dev Administrator");
      await page.goto(path);
      await hydrated(page);
      const row = page.locator("nav").filter({ has: page.locator('ul > li > a[aria-current="page"]') });
      await expect(row).toHaveCount(1);
      await expectCurrentInRow(page, row);
    });
  }
});
