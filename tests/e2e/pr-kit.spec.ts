import { expect, type Page, test } from "@playwright/test";
import { signIn } from "./support/featured-event";

/**
 * BR-REQ-060-01, BR-REQ-041-01 criteria 1 and 6, §1015 — «PR Kit» (the owner, 2026-11-20: «also put them in the backoffice
 * website and call it "PR Kit" so we can download it at any time»), the Organizer's and the Administrators' since §1097 (the
 * owner, 2026-12-09: «Volunteers should not be able to see the PR kit, just the admins and organizers»), on a production build,
 * at 320 pixels and on a desktop:
 *
 * - the Organizer opens «PR Kit» from the backoffice's top bar; a «Voluntar» has no such tab and no page;
 * - the page holds the logo in two shapes and three inks, the logo before it folded below as «Logo V1 — învechit» (§1098), the
 *   sticker sheets, the poster and the colour, and nothing on it scrolls sideways;
 * - every download is a 44-pixel target, and a press on a sticker sheet saves a PDF named from the club's slug.
 */
async function fitsTheScreen(page: Page): Promise<void> {
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  expect(overflow, "horizontal overflow").toBeLessThanOrEqual(0);
}

test.describe("§1015 «PR Kit» for the Organizer, never a volunteer (§1097)", () => {
  test("the Organizer opens «PR Kit» from the top bar and saves a sticker sheet as a PDF", async ({ page }) => {
    await signIn(page, "Dev Moderator");
    await page.getByTestId("admin-groups").getByRole("link", { name: "CMS" }).click();
    await page.getByRole("tab", { name: "PR Kit" }).click();
    await expect(page).toHaveURL(/\/ro\/admin\/pr-kit$/);
    await expect(page.getByRole("heading", { name: "PR Kit", exact: true })).toBeVisible();
    await expect(page.getByRole("tab", { name: "PR Kit" })).toHaveAttribute("aria-selected", "true");

    // The logo folds (the owner, 2026-12-17): closed on arrival, opened for what follows.
    const logoFold = page.getByTestId("pr-kit-logo");
    await expect(logoFold).not.toHaveAttribute("open", /.*/);
    await logoFold.locator("summary").click();
    // The lockup's parts (§1119): folded as well, opened for the measuring below — the runners together and alone, the mountain, the lettering.
    const partsFold = page.getByTestId("pr-kit-logo-parts");
    await expect(partsFold).not.toHaveAttribute("open", /.*/);
    await partsFold.locator("summary").click();
    await expect(partsFold.getByTestId("pr-kit-logo-tile")).toHaveCount(15);
    const part = partsFold.getByTestId("pr-kit-logo-tile").first().locator("img");
    await expect.poll(() => part.evaluate((image: HTMLImageElement) => image.complete && image.naturalWidth > 0)).toBe(true);
    await expect(page.getByTestId("pr-kit-logo").getByTestId("pr-kit-logo-tile")).toHaveCount(6);
    // «Monocrom» (§1120): the club's-colour tile in one colour hands out its «-mono» files, and back.
    const blue = page.getByTestId("pr-kit-logo").locator('[data-testid="pr-kit-logo-tile"][data-ink="primary"]').first();
    await expect(blue.getByTestId("pr-kit-logo-svg")).toHaveAttribute("href", /-logo-primary\.svg$/);
    await blue.getByTestId("pr-kit-logo-mono").check();
    await expect(blue).toHaveAttribute("data-style", "mono");
    await expect(blue.getByTestId("pr-kit-logo-svg")).toHaveAttribute("href", /-logo-primary-mono\.svg$/);
    await blue.getByTestId("pr-kit-logo-mono").uncheck();
    // The first logo, folded below: its six faces saved straight from the frozen files, never through the kit's route (§1098).
    const v1 = page.getByTestId("pr-kit-logo-v1");
    await expect(v1.getByTestId("pr-kit-logo-tile")).toHaveCount(6);
    for (const href of await v1.locator("a[href]").evaluateAll((anchors) => anchors.map((anchor) => anchor.getAttribute("href") ?? ""))) {
      expect(href).toMatch(/^\/brand\/kit-v1\/[a-z0-9-]+\.(svg|png)$/);
    }
    await expect(v1.locator("a[href]:not([download])")).toHaveCount(0);
    await expect(page.getByTestId("pr-kit-sheet")).toHaveCount(6);
    await expect(page.getByTestId("pr-kit-poster")).toBeVisible();
    await expect(page.getByTestId("pr-kit-colour-hex")).toContainText("#");
    // The previews are the kit's own files, served and drawn.
    const preview = page.getByTestId("pr-kit-logo-tile").first().locator("img");
    await expect.poll(() => preview.evaluate((image: HTMLImageElement) => image.complete && image.naturalWidth > 0)).toBe(true);
    await fitsTheScreen(page);

    // Every download a thumb can hit.
    const links = page.locator('a[href^="/api/admin/pr-kit/"]');
    expect(await links.count()).toBeGreaterThanOrEqual(6 * 3 + 6 + 15 * 3);
    for (const box of await links.evaluateAll((anchors) => anchors.map((anchor) => anchor.getBoundingClientRect().toJSON() as DOMRect))) {
      expect(Math.round(box.height * 10) / 10).toBeGreaterThanOrEqual(44);
      expect(Math.round(box.width * 10) / 10).toBeGreaterThanOrEqual(44);
    }

    const sheet = page.getByTestId("pr-kit-sheet").filter({ has: page.locator('a[href="/api/admin/pr-kit/stickers/qr-12"]') });
    const [download] = await Promise.all([page.waitForEvent("download"), sheet.getByRole("link").click()]);
    expect(download.suggestedFilename()).toMatch(/^[a-z0-9-]+-stickers-qr-12-per-sheet\.pdf$/);
    const stream = await download.createReadStream();
    const chunks: Buffer[] = [];
    for await (const chunk of stream) chunks.push(Buffer.from(chunk));
    const pdf = Buffer.concat(chunks);
    expect(pdf.subarray(0, 5).toString("latin1")).toBe("%PDF-");
    expect(pdf.toString("latin1").match(/\/Type \/Page\b(?!s)/g)).toHaveLength(1);
    // Still on the page: a download is not a navigation.
    await expect(page).toHaveURL(/\/ro\/admin\/pr-kit$/);
    await fitsTheScreen(page);
  });

  test("a «Voluntar» has no «PR Kit»: no tab, and the page is not found", async ({ page }) => {
    await signIn(page, "Dev Contributor");
    await expect(page.getByRole("tab", { name: "PR Kit" })).toHaveCount(0);
    const response = await page.goto("/ro/admin/pr-kit");
    expect(response?.status()).toBe(404);
  });

  test("a logo's PDF and the poster download for the Organizer as well", async ({ page }) => {
    await signIn(page, "Dev Moderator");
    await page.goto("/ro/admin/pr-kit");
    await page.getByTestId("pr-kit-logo").locator("summary").click();
    const pdf = page.getByTestId("pr-kit-logo-pdf").first();
    const [logo] = await Promise.all([page.waitForEvent("download"), pdf.click()]);
    expect(logo.suggestedFilename()).toMatch(/^[a-z0-9-]+-logo-primary\.pdf$/);
    // The suite's server sets a channel address (`playwright.config.ts`), so the poster is offered.
    const [poster] = await Promise.all([page.waitForEvent("download"), page.getByTestId("pr-kit-poster-download").click()]);
    expect(poster.suggestedFilename()).toMatch(/^[a-z0-9-]+-youtube-poster-a4-ro\.pdf$/);
  });

  test("a photo is watermarked in the browser and saved as a JPEG, nothing uploaded", async ({ page }) => {
    await signIn(page, "Dev Moderator");
    await page.goto("/ro/admin/pr-kit");
    const tool = page.getByTestId("pr-kit-watermark");
    await expect(tool.getByTestId("pr-kit-watermark-download")).toBeDisabled();
    const uploads: string[] = [];
    page.on("request", (request) => {
      if (request.method() !== "GET") uploads.push(request.url());
    });
    // A 1×1 PNG, made in the test: the tool reads it from memory.
    const png = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=", "base64");
    await tool.getByTestId("pr-kit-watermark-file").setInputFiles({ name: "cros.png", mimeType: "image/png", buffer: png });
    await expect(tool.getByText("cros.png")).toBeVisible();
    const [file] = await Promise.all([page.waitForEvent("download"), tool.getByTestId("pr-kit-watermark-download").click()]);
    expect(file.suggestedFilename()).toBe("cros-watermark.jpg");
    expect(uploads).toEqual([]);
    await fitsTheScreen(page);
  });
});
