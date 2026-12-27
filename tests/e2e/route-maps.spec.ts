import { expect, type Locator, type Page, type Request, test } from "@playwright/test";
import { confirmDialog } from "./support/confirm";
import { fillDateField, fillTimeField, hydrated, signIn } from "./support/featured-event";
import { languagePanel, languageTab, openEditorBox, openFold } from "./support/fold";
import { ahead } from "./support/dates";

/**
 * BR-REQ-011-01 and BR-REQ-050-02 (§718) — «Traseul»'s Strava and Garmin Connect maps, behind one
 * press each, and the GPX file the club uploads.
 *
 * The owner, 2026-10-11: «so basically I need to put all: Garmin Connect embedded, Strava embedded,
 * Garmin Connect link, Strava link AND GPX file» — «Garmin Connect / Strava in tabs and GPX file at
 * the bottom of them».
 *
 * Walked through the rendered editor (the two embed codes pasted as the services give them, a GPX
 * uploaded) and the published page, where the browser's own request listener proves that nothing is
 * asked of Strava or Garmin before the visitor presses, and that one press loads that one map only.
 * The two services' hosts are answered by the test itself (`page.route`), so the run never reaches
 * them; every id and token is invented. Its own event, so the two projects never share a row.
 *
 * Since §739 the maps are open from the start, with no press; since §1141 Strava is asked for its map
 * only once the reader is within a screen of it, so each test scrolls to the frame before it expects
 * a request, and one proves that nothing is asked before and that the request comes a screen ahead,
 * with the map still under the fold.
 */

const STRAVA_ID = "1111222233334444555";
const GARMIN_ID = "987654321";
const TOKEN = "abc123def456abc123def456abc123def456abcd";
// Built from parts, like every address in the suite.
const STRAVA_EMBEDS = ["https:/", "strava-embeds.com", "embed.js"].join("/");
const GARMIN_EMBED_SRC = ["https:/", "connect.garmin.com", "embed", "course", GARMIN_ID].join("/");
const GARMIN_LINK = ["https:/", "connect.garmin.com", "modern", "course", GARMIN_ID].join("/");
const STRAVA_EMBED = `<div class="strava-embed-placeholder" data-embed-type="route" data-embed-id="${STRAVA_ID}" data-style="hybrid" data-map-hash="11.66/45.6375/25.5935" data-from-embed="false" data-token="${TOKEN}"></div><script src="${STRAVA_EMBEDS}"></script>`;
const GARMIN_EMBED = `<iframe src=${GARMIN_EMBED_SRC} width='465' height='548' title='Course Embed'></iframe>`;
const TRACK = Buffer.from(
  `<?xml version="1.0" encoding="UTF-8"?>\n<gpx version="1.1" creator="e2e" xmlns="http://www.topografix.com/GPX/1/1"><trk><name>Tâmpa</name><trkseg><trkpt lat="45.6375" lon="25.5935"><ele>600</ele></trkpt></trkseg></trk></gpx>\n`,
);

/** A request to either service: what must not happen before a press. */
const PROVIDER = /(^|\.)(strava-embeds\.com|strava\.com|garmin\.com)$/;
const PROVIDER_ROUTE = (url: URL) => PROVIDER.test(url.hostname);
const isProvider = (request: Request) => PROVIDER.test(new URL(request.url()).hostname);

let slug = "";
let slugEn = "";

const heightOf = async (target: Locator) => (await target.boundingBox())?.height ?? 0;

/** Answers both services' hosts locally and keeps every request made to them. */
async function watchProviders(page: Page): Promise<Request[]> {
  const seen: Request[] = [];
  page.on("request", (request) => {
    if (isProvider(request)) seen.push(request);
  });
  await page.route(PROVIDER_ROUTE, (route) => route.fulfill({ status: 200, contentType: "text/html", body: "<!doctype html><title>map</title><p>map</p>" }));
  return seen;
}

test.describe.serial("BR-REQ-011-01 «Traseul»'s maps and GPX (§718)", () => {
  test("are pasted in «Traseul», the file uploaded in «Linkuri și fișiere», and the event is published", async ({ page }) => {
    test.setTimeout(test.info().timeout + 60_000);
    const suffix = `${test.info().project.name}-${Date.now().toString(36)}`;
    slug = `harta-traseului-${suffix}`;
    slugEn = `route-map-${suffix}`;
    const field = (name: string) => page.locator(`textarea[name="${name}"], input[name="${name}"]`).first();

    await signIn(page, "Dev Administrator");
    await page.goto("/ro/admin/events/new");
    await hydrated(page);
    await fillDateField(page, "Începutul evenimentului", ahead("2027-05-15"));
    await fillTimeField(page, "Ora", "19:00");
    await field("event.locationName").fill("Stația de telecabină Tâmpa");
    await field("event.locationNameEn").fill("Tâmpa cable car station");
    await field("translations.ro.title").fill(`Harta traseului ${suffix}`);
    await field("translations.ro.slug").fill(slug);
    await languageTab(page, "title", "en").click();
    await field("translations.en.title").fill(`The route's map ${suffix}`);
    await languageTab(page, "address", "en").click();
    await field("translations.en.slug").fill(slugEn);
    await page.getByRole("button", { name: "Creează evenimentul" }).click();
    await expect(page).toHaveURL(/\/admin\/events\/[0-9a-f-]{36}/);
    await hydrated(page);

    const course = await openEditorBox(page, "Traseul");
    await field("event.routeGarmin").fill(GARMIN_EMBED);
    await field("event.routeStrava").fill(STRAVA_EMBED);
    // The file is uploaded in «Linkuri și fișiere» (the owner looked for it on the GPX row), not in «Traseul».
    await expect(course.getByTestId("route-gpx-input")).toHaveCount(0);
    const links = await openEditorBox(page, "Linkuri și fișiere");
    await links.getByTestId("route-gpx-input").setInputFiles({ name: "Traseu Tâmpa.gpx", mimeType: "application/gpx+xml", buffer: TRACK });
    await expect(links.getByTestId("route-gpx-current")).toContainText("Traseu Tâmpa.gpx", { timeout: 20_000 });
    // A row of kind GPX offers the same upload.
    await links.getByRole("combobox", { name: "Tip" }).first().click();
    await page.getByRole("option", { name: "Traseul (GPX)" }).click();
    await expect(links.getByTestId("link-row-upload-gpx")).toBeVisible();
    await links.getByRole("combobox", { name: "Tip" }).first().click();
    await page.getByRole("option", { name: "Link", exact: true }).click();
    await expect(links.getByTestId("link-row-upload-gpx")).toHaveCount(0);

    const excerpt = async (locale: "ro" | "en", text: string) => {
      const panel = languagePanel(page, "title", locale);
      await openFold(panel.locator(`[data-rich-text-fold="translations.${locale}.excerptBody"]`));
      await panel.locator(`[data-rich-text="translations.${locale}.excerptBody"] [data-field]`).click();
      await page.keyboard.type(text);
    };
    await openEditorBox(page, "Titlu și rezumat");
    await excerpt("ro", "Alergare pe Tâmpa, cu harta traseului.");
    await languageTab(page, "title", "en").click();
    await excerpt("en", "A run on the Tâmpa, with the route's map.");

    await page.getByRole("button", { name: "Salvează", exact: true }).click();
    await page.waitForURL(/saved=event/);
    // The closed card names what is set, and the box gives back the stored map, never other markup.
    await expect(page.locator("#box-course")).toContainText("Garmin");
    await expect(page.locator("#box-links")).toContainText("GPX încărcat");
    await openEditorBox(page, "Traseul");
    await expect(field("event.routeGarmin")).toHaveValue(GARMIN_LINK);
    await expect(field("event.routeStrava")).toHaveValue(new RegExp(`data-embed-id="${STRAVA_ID}"[\\s\\S]*data-token="${TOKEN}"`));
    await expect(field("event.routeStrava")).not.toHaveValue(/script/);

    await page.getByRole("button", { name: "Trimite spre verificare" }).click();
    await page.waitForURL(/saved=IN_REVIEW/);
    await page.getByRole("button", { name: "Publică" }).click();
    await confirmDialog(page);
    await page.waitForURL(/saved=PUBLISHED/);
  });

  test("open from the start (§739): the chosen tab's map is asked for once the reader reaches it (§1141), the other one only when its tab is chosen", async ({ page }) => {
    const seen = await watchProviders(page);
    const stravaLoaded = page.waitForRequest((request) => new URL(request.url()).hostname === "strava-embeds.com");
    await page.goto(`/ro/evenimente/${slug}`);
    await hydrated(page);
    const section = page.locator("section#route");
    await expect(section.getByRole("heading", { name: "Traseul", exact: true })).toBeVisible();

    // Strava first, chosen; Garmin beside it. Both links are there, built from the ids.
    const tabs = section.getByRole("tab");
    await expect(tabs).toHaveText(["Strava", "Garmin Connect"]);
    await expect(tabs.first()).toHaveAttribute("aria-selected", "true");
    for (const tab of await tabs.all()) expect(await heightOf(tab)).toBeGreaterThanOrEqual(44);
    const garmin = section.getByTestId("route-map-garmin");
    const strava = section.getByTestId("route-map-strava");
    await expect(strava).toBeVisible();
    await expect(garmin).toBeHidden();
    await expect(garmin.locator(`a[href="${GARMIN_LINK}"]`)).toContainText("Deschide în Garmin Connect");
    await expect(strava).toContainText("Harta vine de la Strava; Strava vede adresa ta IP.");

    // Strava's map is asked for once the reader reaches it (§1141), no press; never a script of theirs on ours.
    await strava.getByTestId("route-map-frame-strava").scrollIntoViewIfNeeded();
    const request = await stravaLoaded;
    expect(new URL(request.url()).pathname).toBe(`/route/${STRAVA_ID}`);
    expect(new URL(request.url()).searchParams.get("token")).toBe(TOKEN);
    await expect(strava.getByTestId("route-map-frame-strava")).toBeVisible();
    expect(await page.locator("script[src*='strava'], script[src*='garmin']").count()).toBe(0);
    await page.waitForTimeout(500);
    expect(seen.some((made) => /garmin/.test(new URL(made.url()).hostname))).toBe(false);

    // To the Garmin tab with the keyboard: now, and only now, Garmin's map loads.
    const garminLoaded = page.waitForRequest((made) => /garmin/.test(new URL(made.url()).hostname));
    await tabs.first().focus();
    await page.keyboard.press("ArrowRight");
    await expect(tabs.nth(1)).toHaveAttribute("aria-selected", "true");
    await expect(tabs.nth(1)).toBeFocused();
    await expect(garmin).toBeVisible();
    await expect(strava).toBeHidden();
    expect(new URL((await garminLoaded).url()).pathname).toBe(`/embed/course/${GARMIN_ID}`);
    await expect(garmin.getByTestId("route-map-frame-garmin")).toBeVisible();

    // A 320-pixel phone never scrolls sideways for it.
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(overflow).toBeLessThanOrEqual(0);
  });

  test("asks Strava for nothing until the reader is within a screen of the map, a hidden tab's included (§1141)", async ({ page }) => {
    const seen = await watchProviders(page);
    const askedStrava = () => seen.filter((made) => new URL(made.url()).hostname === "strava-embeds.com").length;
    // A short screen, so the map is certainly more than a screen below it on arrival, on the phone and on the desktop.
    await page.setViewportSize({ width: page.viewportSize()?.width ?? 320, height: 200 });
    await page.goto(`/ro/evenimente/${slug}`);
    await hydrated(page);
    const section = page.locator("section#route");
    const strava = section.getByTestId("route-map-strava");
    const frame = strava.getByTestId("route-map-frame-strava");
    expect(
      await frame.evaluate((element) => element.getBoundingClientRect().top / window.innerHeight),
      "this proof needs the map more than a screen below the screen",
    ).toBeGreaterThan(2);

    // Open as the owner chose (§739) and holding its place (§742), but nothing was asked of Strava, or of Garmin.
    await expect(strava.locator("details")).toHaveJSProperty("open", true);
    await expect(frame).toBeVisible();
    expect(await heightOf(frame)).toBeGreaterThanOrEqual(240);
    await page.waitForTimeout(500);
    expect(seen).toHaveLength(0);
    expect(await frame.getAttribute("src")).toBeNull();

    // A hidden tab's frame is never near, even on screen: Garmin's tab chosen without scrolling, then the tabs scrolled to.
    // The tabs are pressed by script on purpose: that press scrolls nothing, and a 200-pixel screen under a sticky
    // header leaves a pointer no room.
    const tabs = section.getByRole("tab");
    await tabs.nth(1).evaluate((tab: HTMLElement) => tab.click());
    await expect(strava).toBeHidden();
    await section.getByRole("tablist").scrollIntoViewIfNeeded();
    await page.waitForTimeout(500);
    expect(askedStrava()).toBe(0);

    // Strava's tab again, the tabs put back under the fold first: shown and within a screen, still under the fold, so
    // now, and only now, Strava is asked, once. The frame starts 12 pixels under the tabs, whose bottom edge the scroll
    // leaves 1.4 screens down: a lead of no screen at all would wait here until the test's time ran out.
    await section.getByRole("tablist").evaluate((element) => window.scrollBy({ top: element.getBoundingClientRect().bottom - 1.4 * window.innerHeight, behavior: "instant" }));
    const stravaLoaded = page.waitForRequest((request) => new URL(request.url()).hostname === "strava-embeds.com");
    await tabs.first().evaluate((tab: HTMLElement) => tab.click());
    expect(new URL((await stravaLoaded).url()).pathname).toBe(`/route/${STRAVA_ID}`);
    expect(
      await frame.evaluate((element) => element.getBoundingClientRect().top / window.innerHeight),
      "the map was asked for while it was still under the fold: the one-screen lead",
    ).toBeGreaterThan(1);
    await page.waitForTimeout(300);
    expect(askedStrava()).toBe(1);
  });

  test("Strava's frame before any message is a phone-sized fallback that follows its width (§742)", async ({ page }) => {
    // Strava's host answered with a card that never posts: the frame stays what the server gave it.
    // Measured on a real public route (2026-10-12): the card is 303 px tall at 288 wide, 345 at 343,
    // 377 at 382, 495 at 520, 639 at 700, 767 at 860: about 0.81 * width + 69. The fallback sits a few
    // pixels above that line, never the old 760 on a phone.
    await page.route(PROVIDER_ROUTE, (route) => route.fulfill({ status: 200, contentType: "text/html", body: "<!doctype html><title>card</title><p>card</p>" }));
    const cardLoaded = page.waitForResponse((response) => new URL(response.url()).hostname === "strava-embeds.com");
    await page.goto(`/ro/evenimente/${slug}`);
    await hydrated(page);
    const frame = page.getByTestId("route-map-frame-strava");
    await expect(frame).toBeVisible();
    // The card is asked for only once the reader is near (§1141): scrolled to and answered, so this measures the
    // frame after a card that posted nothing, not a frame nobody asked for.
    await frame.scrollIntoViewIfNeeded();
    await cardLoaded;
    const box = await frame.boundingBox();
    const width = box?.width ?? 0;
    const card = 0.811 * width + 69;
    expect(box?.height ?? 0).toBeGreaterThanOrEqual(card);
    expect(box?.height ?? 0).toBeLessThanOrEqual(card + 40);
    if ((page.viewportSize()?.width ?? 0) <= 400) expect(box?.height ?? 0).toBeLessThan(400);
  });

  test("Strava's frame takes its card's height the way the real frame posts it: at once, and again on a width change (§742)", async ({ page }) => {
    // The stand-in card posts as soon as its document is ready, with no delay, exactly as Strava's own
    // frame does (`[ns, "BROADCAST_IFRAME_HEIGHT", pixels]`, ns from its fragment): the page's listener
    // must already be on, or the one message is lost. It posts again when its width changes. A message
    // under another namespace, in the same burst, moves nothing.
    const CARD = 260;
    await page.route(PROVIDER_ROUTE, async (route) => {
      await route.fulfill({
        status: 200,
        contentType: "text/html",
        body: `<!doctype html><title>card</title><body style="margin:0"><script>
          const ns = new URLSearchParams(location.hash.slice(1)).get("ns");
          const post = () => {
            parent.postMessage(["other", "BROADCAST_IFRAME_HEIGHT", 900], "*");
            parent.postMessage([ns, "BROADCAST_IFRAME_HEIGHT", ${CARD}], "*");
          };
          post();
          addEventListener("resize", () => setTimeout(post, 200));
        </script><p>card</p></body>`,
      });
    });
    await page.goto(`/ro/evenimente/${slug}`);
    await hydrated(page);
    const frame = page.getByTestId("route-map-frame-strava");
    await expect(frame).toBeVisible();
    // The card is asked for only once the reader is near (§1141).
    await frame.scrollIntoViewIfNeeded();
    await expect.poll(async () => Math.abs((await heightOf(frame)) - CARD), { timeout: 15_000 }).toBeLessThanOrEqual(2);
    // The card around it ends where the frame ends: no gap under the map.
    const around = await frame.locator("xpath=..").boundingBox();
    expect(Math.abs((around?.height ?? 0) - CARD)).toBeLessThanOrEqual(2);
  });

  test("downloads the GPX under the maps, as a file, in either language", async ({ page }) => {
    const seen = await watchProviders(page);
    await page.goto(`/en/events/${slugEn}`);
    const section = page.locator("section#route");
    await expect(section.getByRole("heading", { name: "The route", exact: true })).toBeVisible();
    await expect(section.getByRole("tab")).toHaveText(["Strava", "Garmin Connect"]);
    await expect(section.getByTestId("route-map-garmin")).toContainText("The map comes from Garmin Connect; Garmin sees your IP address.");

    const download = section.getByTestId("route-gpx-download");
    await expect(download).toContainText("Download the route (GPX)");
    await expect(download).toContainText("Traseu Tâmpa.gpx");
    await expect(download).toHaveAttribute("download", "traseu-tampa.gpx");
    expect(await heightOf(download)).toBeGreaterThanOrEqual(44);
    // Below the tabs, as the owner placed it.
    const tabsBox = await section.getByTestId("route-map-tabs").boundingBox();
    const fileBox = await download.boundingBox();
    expect((fileBox?.y ?? 0) > (tabsBox?.y ?? 0)).toBe(true);

    const answer = await page.request.get((await download.getAttribute("href")) ?? "");
    expect(answer.status()).toBe(200);
    expect(answer.headers()["content-type"]).toBe("application/gpx+xml");
    expect(answer.headers()["content-disposition"]).toBe("attachment; filename=\"traseu-tampa.gpx\"; filename*=UTF-8''traseu-tampa.gpx");
    expect(Buffer.from(await answer.body()).equals(TRACK)).toBe(true);
    // Garmin's tab was never chosen: nothing was asked of Garmin.
    expect(seen.some((made) => /garmin/.test(new URL(made.url()).hostname))).toBe(false);
  });
});
