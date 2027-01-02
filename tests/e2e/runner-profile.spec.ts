import { expect, type Page, test } from "@playwright/test";
import sharp from "sharp";
import { hydrated } from "./support/featured-event";
import { openFold } from "./support/fold";

/**
 * §1176, §1178 — «Profilul meu de alergător», in the browser: a member writes how a past race went, with its picture and its links, and ticks
 * that others see it; makes their page, at their name, and chooses who opens it; puts their own picture, from the circle beside their name (§1196); and somebody who has only the link reads the page, its
 * best leading to its race, makes the picture larger, turns to the list and back, and then, when it is the members' or its owner's alone, the 404 of a page that is not there. The local seed approves every platform template (§29), so the notice in force names `{{runnerProfile}}`.
 */
async function noSidewaysScroll(page: Page) {
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
}

test("§1176 a member's own page: a past race with its picture, opened by whom they choose", async ({ page, browser }) => {
  const run = `${test.info().project.name}-${Date.now().toString(36)}`;
  // Two runs write as the same member at once, so each has a best of its own: of two in the same words the page shows one.
  const [race, best] = [`Cursa profilului ${run}`, `PB ${run}`];
  await page.goto("/ro/autentificare?to=members");
  await page.getByRole("button", { name: /Dev Member/ }).click();
  await expect(page).toHaveURL(/\/ro\/zona-membri$/, { timeout: 30_000 });

  // A race already run, asked for as the page's own «Adaugă o cursă» asks: the form is open, and how it went too.
  await page.goto("/ro/zona-membri/curse?past=1");
  await hydrated(page);
  const form = page.getByTestId("race-form");
  await form.getByLabel("Numele cursei").fill(race);
  await form.getByLabel("Ziua").fill("02.05.2026");
  // The wanted time has the same three boxes (§1180), in the part above.
  const went = form.getByTestId("race-result");
  for (const [box, value] of [["Ore", "1"], ["Minute", "52"], ["Secunde", "30"]]) await went.getByLabel(box, { exact: true }).fill(value);
  // What is not asked in sight is in a fold that says what it holds (§1193).
  await openFold(form.getByTestId("race-more"));
  await form.getByLabel("Elevație (m)").fill("412");
  await form.getByLabel("Ritm (min/km)").fill("5:20");
  await form.getByLabel("Record personal").fill(best);
  await form.getByLabel("Link de Strava").fill("https://www.strava.com/activities/1234567890?utm=x");
  await form.getByLabel("Linkul paginii cursei").fill("https://example.test/cursa");
  const photo = await sharp({ create: { width: 1080, height: 1350, channels: 3, background: "#2255ee" } }).jpeg().toBuffer();
  await form.getByTestId("race-picture").locator('input[type="file"]').setInputFiles({ name: "IMG_0042.jpg", mimeType: "image/jpeg", buffer: photo });
  await expect(form.getByTestId("race-picture")).toContainText("Poza e încărcată", { timeout: 20_000 });
  await openFold(form.getByTestId("race-who-sees"));
  await form.getByLabel("Publică").check();
  await noSidewaysScroll(page);
  await form.getByRole("button", { name: "Salvează cursa" }).click();
  await expect(page.getByTestId("race-outcome")).toHaveText(/Am salvat cursa/);

  // The page is made by the first choice; a second run of this spec finds it made and changes it, so both ways are one helper.
  const choose = async (where: string, audience: RegExp, says: string) => {
    const box = page.getByTestId(where);
    if (where === "races-profile") await openFold(box);
    const change = box.locator("details").filter({ hasText: "Schimbă cine îl vede" });
    if ((await change.count()) > 0) await openFold(change);
    await box.getByLabel(audience).check();
    await box.getByRole("button", { name: /^(Fă-mi profilul|Salvează)$/ }).click();
    await expect(page).toHaveURL(/\/ro\/alergatori\/dev-member\?profile=saved$/);
    await expect(page.getByTestId("profile-state")).toContainText(says);
    await hydrated(page);
  };
  await hydrated(page);
  await choose("races-profile", /^Public/, "Profilul tău îl vede oricine are linkul.");
  const address = new URL(page.url()).pathname;
  await noSidewaysScroll(page);

  // Their own picture (§1196): a press on the circle beside their name, the file chosen, and it is on. Never taken off here: the other run of this spec is the same member.
  await page.getByTestId("own-circle").click();
  await expect(page).toHaveURL(/\/ro\/zona-membri\/setari#picture$/);
  await hydrated(page);
  await page.getByTestId("own-picture").locator('input[type="file"]').setInputFiles({ name: "IMG_0043.jpg", mimeType: "image/jpeg", buffer: photo });
  await expect(page.getByTestId("own-picture")).toContainText("Am pus poza.", { timeout: 20_000 });
  const drawn = (on: Page) => on.locator("#main").getByRole("heading", { level: 1 }).locator("xpath=ancestor::*[.//img][1]").locator("img").first().evaluate((image: HTMLImageElement) => image.naturalWidth);
  await expect.poll(() => drawn(page)).toBeGreaterThan(0);
  await noSidewaysScroll(page);
  await page.goto(address);
  await hydrated(page);

  const stranger = await browser.newContext();
  const visitor = await stranger.newPage();
  expect((await visitor.goto(address))?.status()).toBe(200);
  await expect(visitor.getByRole("heading", { level: 1, name: "Dev Member" })).toBeVisible();
  await expect.poll(() => drawn(visitor)).toBeGreaterThan(0);
  await expect(visitor.getByTestId("own-circle")).toHaveCount(0);
  const card = visitor.getByTestId("profile-race").filter({ hasText: race });
  for (const fact of ["2 mai 2026", "1:52:30", "412 m elevație", "5:20/km", best]) await expect(card).toContainText(fact);
  await expect(card.getByRole("link", { name: `Pagina cursei ${race}` })).toHaveAttribute("href", "https://example.test/cursa");
  await expect(card.getByRole("link", { name: `View on Strava: ${race}` })).toHaveAttribute("href", "https://www.strava.com/activities/1234567890");
  // What the year's races come to, and the best they named, a press away from its race.
  await expect(visitor.getByTestId("profile-year").first()).toContainText(/2026\s*\d+ curs/);
  await visitor.getByTestId("profile-bests").getByRole("link").filter({ hasText: race }).click();
  await expect(card).toBeInViewport();
  const picture = card.locator("img");
  await picture.scrollIntoViewIfNeeded();
  await expect.poll(() => picture.evaluate((image: HTMLImageElement) => image.naturalWidth)).toBeGreaterThan(0);
  // A press makes it larger where it is: the same page, no other tab, and closed it is the page again (the owner, 2026-12-31).
  await hydrated(visitor);
  const here = visitor.url();
  await card.getByRole("button", { name: `Mărește poza: Poza de la ${race}` }).click();
  await expect(visitor.getByTestId("picture-preview")).toBeVisible();
  expect(stranger.pages()).toHaveLength(1);
  await visitor.getByRole("button", { name: "Închide" }).click();
  await expect(visitor.getByTestId("picture-preview")).toHaveCount(0);
  expect(visitor.url()).toBe(here);

  // Its link, asked for as a messenger asks once it is sent: whose it is, and a picture that is there.
  const sent = await (await visitor.request.get(address, { headers: { "user-agent": "WhatsApp/2.23.20.0" } })).text();
  const cardOf = (property: string) => new RegExp(`<meta property="${property}" content="([^"]*)"`).exec(sent)?.[1] ?? "";
  expect(cardOf("og:title")).toBe("Dev Member · Portofoliu de curse");
  expect(cardOf("og:description")).toContain("elevație");
  const linkPicture = await visitor.request.get(new URL(cardOf("og:image")).pathname);
  expect([linkPicture.status(), linkPicture.headers()["content-type"]]).toEqual([200, "image/jpeg"]);

  // The same races as a list, narrowed to the bests and back, each choice an address of its own.
  const portfolio = visitor.getByTestId("profile-portfolio");
  await portfolio.getByRole("link", { name: "Listă" }).click();
  await expect(visitor).toHaveURL(/\?view=list$/);
  await expect(visitor.getByTestId("profile-race-line").filter({ hasText: race })).toContainText("1:52:30");
  await noSidewaysScroll(visitor);
  await visitor.goto(`${address}?best=1`);
  await expect(card).toBeVisible();
  await hydrated(visitor);
  await portfolio.getByRole("link", { name: "Scoate filtrul: Cu record" }).click();
  await expect(visitor).toHaveURL(new RegExp(`${address}$`));
  await expect(card).toBeVisible();
  // Nothing to press but the links, and no search engine asked in.
  await expect(visitor.getByTestId("profile-state")).toHaveCount(0);
  await expect(card.getByRole("link", { name: `Schimbă ${race}` })).toHaveCount(0);
  await expect(visitor.locator('meta[name="robots"]').first()).toHaveAttribute("content", /noindex/);
  await noSidewaysScroll(visitor);

  // The members' and its owner's own answer a visitor alike, and as a name nobody has here does.
  const notHere = async (at: string) => {
    expect((await visitor.goto(at))?.status()).toBe(404);
    await expect(visitor.getByRole("heading", { level: 1, name: "Nu găsim profilul." })).toBeVisible();
    await expect(visitor.locator("main").getByRole("link", { name: "Intră în cont" })).toBeVisible();
    await expect(visitor.getByText("Dev Member")).toHaveCount(0);
  };
  await choose("profile-state", /^Doar membrii/, "Profilul tău îl văd doar membrii");
  await notHere(address);
  await choose("profile-state", /^Privat/, "Profilul tău îl vezi doar tu.");
  await notHere(address);
  await notHere("/ro/alergatori/nimeni-cu-numele-asta");
  await stranger.close();

  // Its owner still reads it, and the race is changed and deleted from its card.
  await page.getByTestId("profile-race").filter({ hasText: race }).getByRole("link", { name: `Schimbă ${race}` }).click();
  await expect(page).toHaveURL(/\/ro\/zona-membri\/curse\?edit=/);
  await hydrated(page);
  for (const [box, value] of [["Ore", "1"], ["Minute", "52"], ["Secunde", "30"]]) await expect(page.getByTestId("race-result").getByLabel(box, { exact: true })).toHaveValue(value);
  await page.getByRole("button", { name: "Șterge cursa" }).click();
  await expect(page.getByTestId("race-outcome")).toHaveText(/Am șters cursa/);
  await page.goto(address);
  await expect(page.getByTestId("profile-race").filter({ hasText: race })).toHaveCount(0);
});
