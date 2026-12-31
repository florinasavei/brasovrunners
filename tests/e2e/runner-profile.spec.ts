import { expect, type Page, test } from "@playwright/test";
import sharp from "sharp";
import { hydrated } from "./support/featured-event";
import { openFold } from "./support/fold";

/**
 * §1176 — «Profilul meu de alergător», in the browser: a member writes how a past race went, with its picture and its link, and ticks
 * that others see it; makes their page and chooses who opens it; and somebody who has only the link reads the page, then the members'
 * door, then a 404. The local seed approves every platform template (§29), so the notice in force names `{{runnerProfile}}`.
 */
async function noSidewaysScroll(page: Page) {
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
}

test("§1176 a member's own page: a past race with its picture, opened by whom they choose", async ({ page, browser }) => {
  const race = `Cursa profilului ${test.info().project.name}-${Date.now().toString(36)}`;
  await page.goto("/ro/autentificare?to=members");
  await page.getByRole("button", { name: /Dev Member/ }).click();
  await expect(page).toHaveURL(/\/ro\/zona-membri$/, { timeout: 30_000 });

  // A race already run, asked for as the page's own «Adaugă o cursă» asks: the form is open, and how it went too.
  await page.goto("/ro/zona-membri/curse?past=1");
  await hydrated(page);
  const form = page.getByTestId("race-form");
  await form.getByLabel("Numele cursei").fill(race);
  await form.getByLabel("Ziua").fill("02.05.2026");
  await form.getByLabel("Timp", { exact: true }).fill("1:52:30");
  await form.getByLabel("Elevație (m)").fill("412");
  await form.getByLabel("Ritm (min/km)").fill("5:20");
  await form.getByLabel("Record personal").fill("PB la semimaraton");
  await form.getByLabel("Link de Strava").fill("https://www.strava.com/activities/1234567890?utm=x");
  const photo = await sharp({ create: { width: 1080, height: 1350, channels: 3, background: "#2255ee" } }).jpeg().toBuffer();
  await form.getByTestId("race-picture").locator('input[type="file"]').setInputFiles({ name: "IMG_0042.jpg", mimeType: "image/jpeg", buffer: photo });
  await expect(form.getByTestId("race-picture")).toContainText("Poza e încărcată", { timeout: 20_000 });
  await form.getByLabel("O văd și ceilalți").check();
  await noSidewaysScroll(page);
  await form.getByRole("button", { name: "Salvează cursa" }).click();
  await expect(page.getByTestId("race-outcome")).toHaveText(/Am salvat cursa/);

  // The page is made by the first choice; a second run of this spec finds it made and changes it, so both ways are one helper.
  const choose = async (where: string, audience: RegExp, says: string) => {
    const box = page.getByTestId(where);
    const change = box.locator("details").filter({ hasText: "Schimbă cine îl vede" });
    if ((await change.count()) > 0) await openFold(change);
    await box.getByLabel(audience).check();
    await box.getByRole("button", { name: /^(Fă-mi profilul|Salvează)$/ }).click();
    await expect(page).toHaveURL(/\/ro\/alergatori\/dev-member-[a-z0-9]{5}\?profile=saved$/);
    await expect(page.getByTestId("profile-state")).toContainText(says);
    await hydrated(page);
  };
  await hydrated(page);
  await choose("races-profile", /^Public/, "Profilul tău îl vede oricine are linkul.");
  const address = new URL(page.url()).pathname;
  await noSidewaysScroll(page);

  const stranger = await browser.newContext();
  const visitor = await stranger.newPage();
  expect((await visitor.goto(address))?.status()).toBe(200);
  await expect(visitor.getByRole("heading", { level: 1, name: "Dev Member" })).toBeVisible();
  const card = visitor.getByTestId("profile-race").filter({ hasText: race });
  for (const fact of ["1:52:30", "412 m", "5:20/km", "PB la semimaraton"]) await expect(card).toContainText(fact);
  await expect(card.getByRole("link", { name: `View on Strava: ${race}` })).toHaveAttribute("href", "https://www.strava.com/activities/1234567890");
  const picture = card.getByRole("img", { name: `Poza de la ${race}` });
  await picture.scrollIntoViewIfNeeded();
  await expect.poll(() => picture.evaluate((image: HTMLImageElement) => image.naturalWidth)).toBeGreaterThan(0);
  // Nothing to press but the links, and no search engine asked in.
  await expect(visitor.getByTestId("profile-state")).toHaveCount(0);
  await expect(card.getByRole("link", { name: `Schimbă ${race}` })).toHaveCount(0);
  await expect(visitor.locator('meta[name="robots"]').first()).toHaveAttribute("content", /noindex/);
  await noSidewaysScroll(visitor);

  await choose("profile-state", /^Doar membrii/, "Profilul tău îl văd doar membrii");
  expect((await visitor.goto(address))?.status()).toBe(200);
  await expect(visitor.locator("main").getByRole("link", { name: "Intră în cont" })).toBeVisible();
  await expect(visitor.getByText("Dev Member")).toHaveCount(0);

  await choose("profile-state", /^Privat/, "Profilul tău îl vezi doar tu.");
  expect((await visitor.goto(address))?.status()).toBe(404);
  await stranger.close();

  // Its owner still reads it, and the race is changed and deleted from its card.
  await page.getByTestId("profile-race").filter({ hasText: race }).getByRole("link", { name: `Schimbă ${race}` }).click();
  await expect(page).toHaveURL(/\/ro\/zona-membri\/curse\?edit=/);
  await hydrated(page);
  await expect(page.getByTestId("race-form").getByLabel("Timp", { exact: true })).toHaveValue("1:52:30");
  await page.getByRole("button", { name: "Șterge cursa" }).click();
  await expect(page.getByTestId("race-outcome")).toHaveText(/Am șters cursa/);
  await page.goto(address);
  await expect(page.getByTestId("profile-race").filter({ hasText: race })).toHaveCount(0);
});
