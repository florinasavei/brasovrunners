import { randomBytes } from "node:crypto";
import { readFileSync } from "node:fs";
import { expect, test } from "@playwright/test";
import sharp from "sharp";
import { confirmDialog } from "./support/confirm";
import { hydrated, signIn } from "./support/featured-event";

/**
 * BR-REQ-054-01 (§1145) — «Poze private» through the browser: the file that comes back is the one that went up, byte for byte, which the
 * gallery's own uploader, drawing its copy first, cannot promise. The archive of a test server is its memory, so one test does all of it.
 */
test("BR-REQ-054-01 a private album: photographs up, one back byte for byte, one deleted, then the album", async ({ page, playwright, baseURL }) => {
  const album = `Luni, iarna ${test.info().project.name} ${Date.now().toString(36)}`;
  // Heavier than the ten megabytes a request keeps when the site's proxy reads it first (`src/proxy.ts` leaves `/api` out): none of it may be cut.
  const [large, small] = await Promise.all([
    sharp(randomBytes(2400 * 1600 * 3), { raw: { width: 2400, height: 1600, channels: 3 } }).png({ compressionLevel: 0 }).toBuffer(),
    sharp({ create: { width: 640, height: 480, channels: 3, background: "#2255ee" } }).jpeg().toBuffer(),
  ]);
  expect(large.byteLength).toBeGreaterThan(10 * 1024 * 1024);

  await signIn(page, "Dev Administrator");
  await page.goto("/ro/admin/gallery");
  await page.getByRole("link", { name: "Poze private" }).click();
  await expect(page).toHaveURL(/\/ro\/admin\/gallery\/private$/);
  await hydrated(page);

  // An album is its name: without one nothing is asked for, and the page says what is missing.
  const upload = page.getByRole("button", { name: "Încarcă fotografii" });
  await upload.click();
  await expect(page.getByText("Scrie întâi numele albumului.")).toBeVisible();
  await page.getByLabel("Numele albumului").fill(album);
  const [chooser] = await Promise.all([page.waitForEvent("filechooser"), upload.click()]);
  await chooser.setFiles([
    { name: "IMG_0042.png", mimeType: "image/png", buffer: large },
    { name: "copie.jpg", mimeType: "image/jpeg", buffer: small },
  ]);

  // Once all are in, the album itself: each with its own pixels, and the shrunk copy told apart from an original.
  await expect(page.getByRole("heading", { name: album })).toBeVisible({ timeout: 20_000 });
  const photos = page.getByTestId("private-photo");
  await expect(photos).toHaveCount(2);
  const original = photos.filter({ hasText: "IMG_0042.png" });
  const copy = photos.filter({ hasText: "copie.jpg" });
  await expect(original).toContainText("2400 × 1600 px");
  await expect(original).not.toContainText("Copie mică");
  await expect(copy).toContainText("Copie mică");
  await expect.poll(() => original.locator("img").evaluate((img: HTMLImageElement) => img.naturalWidth)).toBe(640);
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
  await test.info().attach("a-private-album", { body: await page.screenshot({ path: test.info().outputPath("private-album.png"), fullPage: true }), contentType: "image/png" });

  // The file as it came, under its own name; and nothing for anybody without a session.
  const link = original.getByRole("link", { name: "Descarcă" });
  const [download] = await Promise.all([page.waitForEvent("download"), link.click()]);
  expect(download.suggestedFilename()).toBe("IMG_0042.png");
  expect(readFileSync(await download.path()).equals(large)).toBe(true);
  const nobody = await playwright.request.newContext({ baseURL });
  expect((await nobody.get((await link.getAttribute("href")) as string)).status()).toBe(401);
  await nobody.dispose();

  await copy.getByRole("button", { name: "Șterge" }).click();
  await confirmDialog(page, "Ștergi fotografia?");
  await expect(photos).toHaveCount(1);
  await expect(original).toBeVisible();

  await page.getByRole("button", { name: "Șterge albumul" }).click();
  await confirmDialog(page, "Ștergi albumul?");
  await expect(page).toHaveURL(/\/ro\/admin\/gallery\/private\?saved=privateAlbumDeleted/);
  await expect(page.getByRole("link", { name: album })).toHaveCount(0);
});
