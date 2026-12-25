import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { countedPage } from "@/modules/site-visits/domain/pages";
import { isProgram, minuteGate, parseView, VIEW_MAX_LENGTH } from "@/modules/site-visits/domain/received";
import { siteOf, VISIT_SOURCES, visitStart } from "@/modules/site-visits/domain/source";
import { type OpenedPage, refusesCounting, viewOf } from "@/modules/site-visits/domain/view";
import en from "../../../messages/en.json";
import ro from "../../../messages/ro.json";

/**
 * §1126 — the site's visits: which pages are counted and under which address, where a visit is said to come from, what a page
 * tells the site and what the site accepts of it.
 */
describe("§1126 the pages a visit is counted on", () => {
  it("counts the public pages, each under its own address in its own language", () => {
    for (const path of ["/ro", "/en", "/ro/evenimente", "/en/events", "/ro/evenimente/cros-2027", "/en/events/cross-2027/register", "/ro/galerie", "/ro/contact"]) {
      expect(countedPage(path), path).toBe(path);
    }
  });

  it("counts a calendar's months, years and lists as the calendar", () => {
    for (const path of ["/ro/calendar", "/ro/calendar/2026-10", "/ro/calendar/2026-10/list", "/ro/calendar/2026"]) {
      expect(countedPage(path), path).toBe("/ro/calendar");
    }
  });

  it("never counts a page an email's link opens, nor lets its address out when a letter is missing (AGENTS.md §12.8)", () => {
    for (const path of [
      "/ro/inregistrari/confirmare/abc123",
      "/en/registrations/confirm/abc123",
      "/en/registrations/confrm/abc123",
      "/ro/inscrieri/ale-mele/abc123",
      "/ro/inscriri/ale-mele/abc123",
      "/en/coming/abc123",
      "/ro/noutati/abonament/abc123",
      "/en/newsletter/confirm/abc123",
    ]) {
      expect(countedPage(path), path).toBeNull();
    }
  });

  it("never counts the backoffice, the members' zone, the sign-in, an unknown address or one with no language", () => {
    for (const path of ["/ro/admin", "/ro/admin/seo/visits", "/ro/zona-membri", "/en/members-area", "/ro/autentificare", "/ro/nu-exista", "/", "", "/de", "/evenimente", "/ro/evenimente/Cros%202027", "/ro/evenimente/a/b/c"]) {
      expect(countedPage(path), path).toBeNull();
    }
  });
});

describe("§1126 where a visit comes from", () => {
  it("knows the places the club's readers come from, their phones' apps among them", () => {
    for (const [referrer, source] of [
      ["https://www.google.com/", "google"],
      ["https://www.google.ro/search", "google"],
      ["https://google.co.uk/", "google"],
      ["android-app://com.google.android.googlequicksearchbox/", "google"],
      ["https://www.bing.com/", "search"],
      ["https://duckduckgo.com/", "search"],
      ["https://l.facebook.com/l.php", "facebook"],
      ["https://m.facebook.com/", "facebook"],
      ["android-app://com.facebook.katana/", "facebook"],
      ["https://l.instagram.com/", "instagram"],
      ["https://www.youtube.com/watch", "youtube"],
      ["https://www.strava.com/clubs/1", "strava"],
      ["https://web.whatsapp.com/", "whatsapp"],
      ["https://chatgpt.com/", "ai"],
      ["https://gemini.google.com/app", "ai"],
      ["https://mail.google.com/mail/u/0/", "email"],
      ["android-app://com.google.android.gm/", "email"],
    ] as const) {
      expect(visitStart(referrer, ""), referrer).toEqual({ source });
    }
  });

  it("names another site by its name alone, never its page, and takes no look-alike for a known one", () => {
    expect(visitStart("https://www.alergotura.ro/calendar?luna=10&cine=ana", "")).toEqual({ source: "site", site: "alergotura.ro" });
    expect(visitStart("https://notgoogle.com/", "")).toEqual({ source: "site", site: "notgoogle.com" });
    expect(visitStart("https://facebook.com.example.org/", "")).toEqual({ source: "site", site: "facebook.com.example.org" });
    // Google's other services are no search of Google's.
    expect(visitStart("https://calendar.google.com/", "")).toEqual({ source: "site", site: "calendar.google.com" });
    expect(visitStart("https://docs.google.com/document/d/abc", "")).toEqual({ source: "site", site: "docs.google.com" });
  });

  it("puts a Google ad's click first, by its mark being there and never by its value", () => {
    expect(visitStart("https://www.google.com/", "?gclid=abc")).toEqual({ source: "ads" });
    expect(visitStart("", "?gbraid=abc")).toEqual({ source: "ads" });
    expect(visitStart("", "?gad_source=1")).toEqual({ source: "ads" });
    expect(visitStart("", "?fbclid=abc")).toEqual({ source: "facebook" });
  });

  it("reads a campaign's source only from its own short list", () => {
    expect(visitStart("", "?utm_source=Newsletter")).toEqual({ source: "email" });
    expect(visitStart("", "?utm_source=ana.pop@example.org")).toEqual({ source: "direct" });
    // The link in an Instagram profile, as Instagram writes it: with Facebook's mark on it too.
    expect(visitStart("", "?utm_source=ig&utm_medium=social&utm_content=link_in_bio&fbclid=abc")).toEqual({ source: "instagram" });
    expect(visitStart("", "?utm_source=somebody&fbclid=abc")).toEqual({ source: "facebook" });
  });

  it("is «direct» when the browser says nothing, or something that is no site's name", () => {
    for (const referrer of ["", "nonsense", "about:blank", "http://localhost:3000/", "http://192.168.0.10/", "http://[::1]/", "file:///C:/a.html"]) {
      expect(visitStart(referrer, ""), referrer).toEqual({ source: "direct" });
      expect(siteOf(referrer), referrer).toBeNull();
    }
  });

  it("has a word for every source in both languages", () => {
    expect(Object.keys(ro.Admin.visits.sources.names).sort()).toEqual([...VISIT_SOURCES].sort());
    expect(Object.keys(en.Admin.visits.sources.names).sort()).toEqual([...VISIT_SOURCES].sort());
  });
});

describe("§1126 what a page tells the site as it opens", () => {
  const opened: OpenedPage = {
    pathname: "/ro/evenimente",
    search: "",
    referrer: "https://www.facebook.com/",
    hostname: "www.club.example.org",
    navigation: "navigate",
    first: true,
    refuses: false,
    driven: false,
    places: false,
  };

  it("says the page and, on the first one reached from outside, where from — and nothing else", () => {
    expect(viewOf(opened)).toEqual({ page: "/ro/evenimente", start: { source: "facebook" } });
    expect(viewOf({ ...opened, referrer: "", search: "?email=ana@example.org&token=abc" })).toEqual({ page: "/ro/evenimente", start: { source: "direct" } });
  });

  it("§1138 asks for the visit's town on that same first page and no other, and only while the privacy notice says so", () => {
    const told: OpenedPage = { ...opened, places: true };
    expect(viewOf(told)).toEqual({ page: "/ro/evenimente", start: { source: "facebook" }, place: true });
    for (const change of [{ first: false }, { navigation: "reload" }, { navigation: "back_forward" }, { referrer: "https://club.example.org/ro" }]) {
      expect(viewOf({ ...told, ...change }), JSON.stringify(change)).toEqual({ page: "/ro/evenimente" });
    }
    // Who asked not to be counted has no town looked up either.
    expect(viewOf({ ...told, refuses: true })).toBeNull();
    expect(viewOf(opened)).not.toHaveProperty("place");
  });

  it("goes on with the same visit on a second page, a reload, the back button and a page opened from another of the site's", () => {
    for (const change of [{ first: false }, { navigation: "reload" }, { navigation: "back_forward" }, { referrer: "https://club.example.org/ro" }]) {
      expect(viewOf({ ...opened, ...change }), JSON.stringify(change)).toEqual({ page: "/ro/evenimente" });
    }
  });

  it("does not call the team's own sign-in a source: from the backoffice, the first public page still names it (§1127)", () => {
    expect(viewOf({ ...opened, referrer: "https://club-1a2b3c.eu1.zitadel.cloud/" })).toEqual({ page: "/ro/evenimente" });
    expect(viewOf({ ...opened, referrer: "https://zitadel.cloud.example.org/" })).toMatchObject({ start: { source: "site" } });
  });

  it("says nothing of a public page an email's link opened with a secret of its own (AGENTS.md §12.8)", () => {
    expect(viewOf({ ...opened, pathname: "/ro/evenimente/cros-2027", search: "?declaratie=abc123" })).toBeNull();
    expect(viewOf({ ...opened, pathname: "/ro/evenimente/cros-2027", search: "?lista=2&invite=abc123" })).toBeNull();
    expect(viewOf({ ...opened, pathname: "/ro/evenimente/cros-2027", search: "?lista=2" })).not.toBeNull();
    // The keys are the ones the emails write.
    const emails = readFileSync(path.resolve(__dirname, "../../../src/modules/notifications/render.ts"), "utf8");
    expect(emails).toContain("?declaratie=${secret}");
    expect(emails).toContain("query: { invite: link.secret }");
  });

  it("reads either of the two settings a browser may have as a no", () => {
    expect(refusesCounting({ globalPrivacyControl: true })).toBe(true);
    expect(refusesCounting({ doNotTrack: "1" })).toBe(true);
    for (const browser of [{}, { globalPrivacyControl: false, doNotTrack: null }, { doNotTrack: "0" }, { doNotTrack: "unspecified" }]) {
      expect(refusesCounting(browser), JSON.stringify(browser)).toBe(false);
    }
  });

  it("says nothing for a reader who asked not to be counted, for a browser a program drives and for a page never counted", () => {
    expect(viewOf({ ...opened, refuses: true })).toBeNull();
    expect(viewOf({ ...opened, driven: true })).toBeNull();
    expect(viewOf({ ...opened, pathname: "/ro/admin" })).toBeNull();
    expect(viewOf({ ...opened, pathname: "/ro/inscrieri/ale-mele/abc123" })).toBeNull();
  });
});

describe("§1126 the island that tells it", () => {
  const source = (relative: string) => readFileSync(path.resolve(__dirname, "../../..", relative), "utf8").replace(/\r\n/g, "\n");

  it("is drawn by the locale layout, and only where the visits are counted", () => {
    const layout = source("src/app/[locale]/layout.tsx");
    expect(layout).toContain("const countsVisits = await visitsCountedOnSite();");
    expect(layout).toContain("const looksUpPlaces = countsVisits && (await visitPlacesOnSite());");
    expect(layout).toContain("{countsVisits && <VisitCounter places={looksUpPlaces} />}");
  });

  it("counts a page once, when it is really shown, and asks the reader's browser first", () => {
    const counter = source("src/modules/site-visits/ui/VisitCounter.tsx");
    for (const line of ["if (!mayCountNow(", "if (counted === address) return;", "first: counted === null,", "refuses: refusesCounting(navigator),", "driven: navigator.webdriver,", " places,\n", 'credentials: "omit",', 'referrerPolicy: "no-referrer",']) {
      expect(counter).toContain(line);
    }
    // Nothing kept in the browser and nothing read from what it keeps.
    expect(counter).not.toMatch(/localStorage|sessionStorage|document\.cookie|indexedDB/);
  });

  it("goes on with the visit when a legal text is opened from the form, which tells it the site and never the page", () => {
    for (const file of ["src/shared/ui/LegalLink.tsx", "src/modules/registrations/ui/ReadAndAgree.tsx"]) {
      expect(source(file), file).toMatch(/rel="noopener"\s+referrerPolicy="origin"/);
      expect(source(file), file).not.toContain('rel="noreferrer"');
    }
    expect(viewOf({ pathname: "/ro/confidentialitate", search: "", referrer: "https://club.example.org/", hostname: "club.example.org", navigation: "navigate", first: true, refuses: false, driven: false, places: false })).toEqual({ page: "/ro/confidentialitate" });
  });
});

describe("§1126 what the site accepts of it", () => {
  const read = (value: unknown) => parseView(JSON.stringify(value));

  it("lets so many through in a minute of the clock, and counts again in the next", () => {
    const hasRoom = minuteGate(2);
    const at = Date.UTC(2026, 11, 22, 15, 0, 59);
    expect([hasRoom(at), hasRoom(at), hasRoom(at + 500)]).toEqual([true, true, false]);
    expect([hasRoom(at + 1000), hasRoom(at + 1000), hasRoom(at + 1000)]).toEqual([true, true, false]);
  });

  it("takes exactly what a page sends", () => {
    expect(read({ page: "/ro" })).toEqual({ page: "/ro" });
    expect(read({ page: "/ro/evenimente", start: { source: "google" } })).toEqual({ page: "/ro/evenimente", start: { source: "google" } });
    expect(read({ page: "/ro", start: { source: "site", site: "alergotura.ro" } })).toEqual({ page: "/ro", start: { source: "site", site: "alergotura.ro" } });
    expect(read({ page: "/ro", start: { source: "direct" }, place: true })).toEqual({ page: "/ro", start: { source: "direct" }, place: true });
  });

  it("refuses everything else a stranger might write", () => {
    for (const value of [
      null,
      "x",
      [],
      {},
      { page: "/ro/admin" },
      { page: "/ro/nu-exista" },
      { page: "/ro/evenimente?email=ana@example.org" },
      { page: "/ro/evenimente/" },
      { page: "https://example.org/ro" },
      { page: "/ro/calendar/2026-10" },
      { page: "/ro", name: "Ana" },
      { page: "/ro", start: {} },
      { page: "/ro", start: { source: "myspace" } },
      { page: "/ro", start: { source: "site" } },
      { page: "/ro", start: { source: "google", site: "google.com" } },
      { page: "/ro", start: { source: "site", site: "<script>" } },
      { page: "/ro", start: { source: "site", site: "ana.pop@example.org" } },
      { page: "/ro", start: { source: "site", site: `${"a".repeat(120)}.ro` } },
      // A town is a visit's, never a page's, and nobody is told one.
      { page: "/ro", place: true },
      { page: "/ro", start: { source: "direct" }, place: false },
      { page: "/ro", start: { source: "direct" }, place: "Brașov" },
      { page: "/ro", start: { source: "direct" }, place: "203.0.113.7" },
    ]) {
      expect(read(value), JSON.stringify(value)).toBeNull();
    }
    expect(parseView("not json")).toBeNull();
    expect(parseView(JSON.stringify({ page: "/ro" }) + " ".repeat(VIEW_MAX_LENGTH))).toBeNull();
  });

  it("leaves out the readers that say they are programs, and a browser with no name", () => {
    for (const agent of [
      "Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)",
      "Mozilla/5.0 (compatible; bingbot/2.0)",
      "facebookexternalhit/1.1",
      "Mozilla/5.0 AppleWebKit/537.36 (KHTML, like Gecko; compatible; GPTBot/1.2)",
      "curl/8.6.0",
      "python-requests/2.32",
      "Mozilla/5.0 HeadlessChrome/120.0.0.0 Safari/537.36",
      "",
      null,
    ]) {
      expect(isProgram(agent), String(agent)).toBe(true);
    }
    for (const agent of [
      "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
      "Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1",
      "Mozilla/5.0 (Linux; Android 11; CUBOT X50) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Mobile Safari/537.36",
      "Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 [FBAN/FBIOS;FBAV/490.0]",
    ]) {
      expect(isProgram(agent), agent).toBe(false);
    }
  });
});
