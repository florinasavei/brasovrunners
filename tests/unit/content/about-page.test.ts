import { beforeEach, describe, expect, it, vi } from "vitest";
import clubLegal from "@club/legal.json";
import type { ClubIdentityShown } from "@/modules/contact/domain/club-identity";
import type { ClubLegalClauses } from "@/modules/legal-documents/templates/club-facts";
import { CLUB_NAME } from "@/theme/brand";

/**
 * §1063 «Despre noi», in sections since §1065: the stored row read leniently (an unreadable value is a draft with nothing written,
 * an address that is not a custom page's is no redirect, a row saved before sections the page it showed, an unreadable section
 * left out and the facts always there), a section never the other language's words (§352), the form's cards as posted, and the
 * facts' section — the association's records, each only while it is set, under the ticks of «Ce arată site-ul despre asociație»
 * for the club's pages — and «Cronologie» as the club's file seeds it.
 *
 * The club's own facts are made up here, as the identity's own tests make them up: the environment's legal name, CIF and real
 * site, the founding day, the founder, the president and how the club began — except where the club's own file is held to every step it
 * writes.
 */
vi.mock("@/shared/config/env", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/shared/config/env")>();
  return { ...actual, env: { ...actual.env, CLUB_LEGAL_NAME: "Asociația Exemplu", CLUB_REGISTRATION_NUMBER: "CIF 00000000", CLUB_STRAVA_URL: undefined, PRODUCTION_SITE_URL: "https://www.exemplu.test" } };
});
vi.mock("@/modules/legal-documents/templates/club-facts", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/modules/legal-documents/templates/club-facts")>();
  return {
    ...actual,
    CLUB_FOUNDED_ON: new Date("2020-01-02T00:00:00Z"),
    CLUB_FIRST_RUN: { day: new Date("2019-05-22T12:00:00Z"), url: "https://example.org/prima-alergare" },
    CLUB_FOUNDER_NAME: "Ana Exemplu",
    CLUB_PRESIDENT_NAME: "Ion Exemplu",
    CLUB_STRAVA_NOTE: { ro: "administrat de Ana Exemplu", en: "run by Ana Exemplu" },
    // Written out of order: the page lists them oldest first.
    CLUB_ORIGINS: actual.clubOrigins([
      { on: "2021-02-14", url: "https://www.example.test/grupul", ro: "Pagina grupului", en: "The group's page" },
      { on: "2019-05-22", url: "https://example.org/prima-alergare", ro: "Prima alergare", en: "The first run" },
      // No public page shows it: the club's own word, without a link.
      { on: "2018-11-15", ro: "Grupul", en: "The group" },
    ]),
    CLUB_PRESS: actual.clubEventGroups([
      { ro: "Alergarea de luni", en: "The Monday run", steps: [{ on: "2019-08-01", url: "https://news.example.test/grupul", ro: "Gazeta Exemplu", en: "Gazeta Exemplu" }] },
    ]),
    CLUB_EVENTS: actual.clubEventGroups([
      { ro: "Alergări", en: "Runs", steps: [{ on: "2020-05-01", url: "https://www.example.test/cursa", title: "Cursa", ro: "Prima", en: "The first" }] },
    ]),
  };
});
let shown: ClubIdentityShown;
vi.mock("@/modules/public-cache/reads", () => ({ cachedClubIdentityShown: async () => shown }));

const { DEFAULT_CLUB_IDENTITY_SHOWN } = await import("@/modules/contact/domain/club-identity");
const { DEFAULT_ABOUT_PAGE, aboutSectionsShown, isMovedAboutAddress, parseAboutPageSettings } = await import("@/modules/content/about/page-settings");
const { ABOUT_MAX_SECTIONS, aboutPageFieldsSchema, aboutPageTitleOf, aboutPageTitleSchema, aboutRowsOf, parseAboutMove } = await import("@/modules/content/about/fields");
const { foundedDay, originsDoc, pressDoc, seededTimeline, siteDomain } = await import("@/modules/content/about/origins");
const { aboutRoots, factsDoc } = await import("@/modules/content/about/roots");
const { CLUB_EVENTS, clubEventGroups, clubOrigins, clubStravaNote } = await import("@/modules/legal-documents/templates/club-facts");
const { EMPTY_DOC, richTextSchema } = await import("@/modules/content/rich-text/domain/schema");

const doc = (text: string) => ({ type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text }] }] });
const pair = (ro: string, en: string) => ({ ro: doc(ro), en: doc(en) });
const NO_TITLE = { ro: "", en: "" };
/** The facts' section as a row saved before sections reads it, and as one appended where a stored list lost it. */
const FACTS = { kind: "facts", id: "facts", visible: true, title: NO_TITLE };
/** A seeded document's steps, each a line of its words: the day, then what it says. */
type Tree = { type?: string; text?: string; content?: Tree[] };
/** Every list's items as the reader reads them, each its first paragraph's words, the headings between the lists left out. */
const lines = (built: unknown) =>
  ((built as Tree).content ?? [])
    .filter((block) => block?.type === "bulletList")
    .flatMap((list) => (list.content ?? []).map((item) => (item.content?.[0]?.content ?? []).map((node) => node.text ?? "").join("")));

describe("§1063 the stored row, read leniently", () => {
  it("reads nothing, or anything that is not an object, as a draft with nothing written", () => {
    for (const value of [undefined, null, "PUBLISHED", 7, [], {}]) expect(parseAboutPageSettings(value)).toEqual(DEFAULT_ABOUT_PAGE);
  });

  it("is published only when it says so, at a whole version from 1, every other value the default's", () => {
    expect(parseAboutPageSettings({ status: "ARCHIVED", version: 4 })).toMatchObject({ status: "DRAFT", version: 4 });
    for (const version of [0, -2, 1.5, "3", null]) expect(parseAboutPageSettings({ status: "PUBLISHED", version }).version).toBe(1);
    expect(parseAboutPageSettings({ status: "PUBLISHED", version: 9 }).status).toBe("PUBLISHED");
  });

  it("keeps an old address only as a custom page's address can be written: lowercase words and hyphens", () => {
    const settings = parseAboutPageSettings({ status: "PUBLISHED", movedFrom: { ro: "despre-noi", en: "About Us", pageId: "x" } });
    expect(settings.movedFrom).toEqual({ ro: "despre-noi", en: null });
    expect(isMovedAboutAddress(settings, "ro", "despre-noi")).toBe(true);
    expect(isMovedAboutAddress(settings, "en", "About Us")).toBe(false);
    for (const slug of ["../admin", "despre noi", "a".repeat(121), ""]) {
      expect(parseAboutPageSettings({ movedFrom: { ro: slug } }).movedFrom.ro).toBeNull();
    }
    // No address moved: nothing redirects, whatever is asked.
    expect(isMovedAboutAddress(DEFAULT_ABOUT_PAGE, "ro", "despre-noi")).toBe(false);
  });

  it("reads the page's own title in both languages or neither — none is the platform's «Despre noi» (§1071)", () => {
    expect(DEFAULT_ABOUT_PAGE.title).toEqual(NO_TITLE);
    expect(parseAboutPageSettings({ title: { ro: "  Povestea   noastră ", en: "Our story" } }).title).toEqual({ ro: "Povestea noastră", en: "Our story" });
    for (const title of [{ ro: "Povestea noastră" }, { ro: "Povestea noastră", en: " " }, "Povestea noastră", { ro: "P".repeat(121), en: "Our story" }]) {
      expect(parseAboutPageSettings({ title }).title).toEqual(NO_TITLE);
    }
    // As posted: one line in each box, both or neither; one alone refused at the empty box, by its posted name.
    expect(aboutPageTitleSchema.parse({ pageTitleRo: " Povestea\n noastră ", pageTitleEn: "Our story" })).toEqual({ ro: "Povestea noastră", en: "Our story" });
    expect(aboutPageTitleSchema.parse({ pageTitleRo: "", pageTitleEn: "  " })).toEqual(NO_TITLE);
    expect(aboutPageTitleSchema.safeParse({ pageTitleRo: "Povestea noastră", pageTitleEn: "" }).error?.issues.map((issue) => issue.path)).toEqual([["pageTitleEn"]]);
    expect(aboutPageTitleSchema.safeParse({ pageTitleRo: "P".repeat(121), pageTitleEn: "Our story" }).error?.issues.map((issue) => issue.path)).toEqual([["pageTitleRo"]]);
    // The form's two boxes, or none at all: then the stored title stays.
    const form = new FormData();
    form.set("pageTitleRo", "Povestea noastră");
    expect(aboutPageTitleOf(form)).toEqual({ pageTitleRo: "Povestea noastră", pageTitleEn: "" });
    expect(aboutPageTitleOf(new FormData())).toBeNull();
  });

  it("reads a text that is not a document as empty, and never answers one language with the other's words (§352)", () => {
    const settings = parseAboutPageSettings({ body: { ro: doc("Suntem clubul."), en: "not a document" }, roots: { ro: 3 } });
    expect(settings.sections[0]).toEqual({ kind: "text", id: "body", visible: true, title: NO_TITLE, body: { ro: doc("Suntem clubul."), en: EMPTY_DOC } });
    // «Rădăcini»'s text says nothing in either language: no section for it.
    expect(settings.sections.map((section) => section.id)).toEqual(["body", "facts", "origins", "press"]);
    expect(aboutSectionsShown(settings, "ro").map((section) => section.id)).toEqual(["body", "facts", "origins", "press"]);
    expect(aboutSectionsShown(settings, "en").map((section) => section.id)).toEqual(["facts", "origins", "press"]);
  });
});

describe("§1065 «Despre noi» in sections: the row read leniently", () => {
  // The club file's own sections follow it from the first read (§1102): a page nobody saved shows the file's text anew.
  const origins = { kind: "text", id: "origins", visible: true, title: { ro: "Cronologie", en: "Timeline" }, followsFile: true };
  const press = { kind: "text", id: "press", visible: true, title: { ro: "În presă", en: "In the press" }, followsFile: true };

  it("reads a row saved before sections as the page it showed: the text, the facts, «Cronologie» from the club's file, «Rădăcini»'s text", () => {
    const settings = parseAboutPageSettings({ status: "PUBLISHED", version: 3, body: pair("Suntem clubul.", "We are the club."), roots: pair("Am pornit.", "We set off.") });
    expect(settings).toMatchObject({ status: "PUBLISHED", version: 3 });
    expect(settings.sections).toEqual([
      { kind: "text", id: "body", visible: true, title: NO_TITLE, body: pair("Suntem clubul.", "We are the club.") },
      FACTS,
      // The club file's steps and its events' on one line (§1083): no section of the events' own.
      { ...origins, body: { ro: seededTimeline("ro"), en: seededTimeline("en") } },
      { ...press, body: { ro: pressDoc("ro"), en: pressDoc("en") } },
      { kind: "text", id: "roots", visible: true, title: NO_TITLE, body: pair("Am pornit.", "We set off.") },
    ]);
    // «În presă» (§1069) by event (§1075), one list since §1078: each event in bold over one line of its sources — the publication
    // linked to the article, its day.
    expect(pressDoc("ro")).toEqual({
      type: "doc",
      content: [
        {
          type: "bulletList",
          content: [
            {
              type: "listItem",
              content: [
                { type: "paragraph", content: [{ type: "text", text: "Alergarea de luni", marks: [{ type: "bold" }] }] },
                {
                  type: "paragraph",
                  content: [
                    { type: "text", text: "Gazeta Exemplu", marks: [{ type: "link", attrs: { href: "https://news.example.test/grupul" } }] },
                    { type: "text", text: ", 1 august 2019" },
                  ],
                },
              ],
            },
          ],
        },
      ],
    });
    expect(lines(pressDoc("en"))).toEqual(["The Monday run"]);
    // No row at all: a draft with the facts and the club file's steps and articles, nothing the club wrote.
    expect(DEFAULT_ABOUT_PAGE).toEqual({
      status: "DRAFT",
      version: 1,
      title: NO_TITLE,
      sections: [
        FACTS,
        { ...origins, body: { ro: seededTimeline("ro"), en: seededTimeline("en") } },
        { ...press, body: { ro: pressDoc("ro"), en: pressDoc("en") } },
      ],
      movedFrom: { ro: null, en: null },
    });
  });

  it("reads stored sections in their order, leaving out what it cannot read, and keeps the facts there, once", () => {
    const text = (id: unknown, extra: Record<string, unknown> = {}) => ({ kind: "text", id, visible: true, title: { ro: "Titlu", en: "Title" }, body: pair("Ro", "En"), ...extra });
    const settings = parseAboutPageSettings({
      sections: [
        text("b"),
        { kind: "facts", id: "facts", visible: false, title: { ro: "  Rădăcinile   noastre ", en: "Our roots" } },
        text("a", { visible: "yes", title: { ro: "Doar română" } }),
        // An id that is not one, a second «a», a text that calls itself the facts, a second facts, a kind nobody wrote: left out.
        text("Not An Id"),
        text("a"),
        text("facts"),
        { kind: "facts", id: "facts", visible: true },
        { kind: "video", id: "c" },
        "a section",
        text("t", { title: { ro: "x".repeat(121), en: "Title" } }),
      ],
    });
    expect(settings.sections).toEqual([
      text("b"),
      { kind: "facts", id: "facts", visible: false, title: { ro: "Rădăcinile noastre", en: "Our roots" } },
      // Shown only when it says so; a title in one language is no title (§352).
      text("a", { visible: false, title: NO_TITLE }),
      text("t", { title: NO_TITLE }),
    ]);
    // A list that lost the facts gets them back, at the end, on the site.
    expect(parseAboutPageSettings({ sections: [text("a")] }).sections).toEqual([text("a"), FACTS]);
    expect(parseAboutPageSettings({ sections: [] }).sections).toEqual([FACTS]);
    // At most the limit of texts; the facts are not one of them.
    const many = parseAboutPageSettings({ sections: Array.from({ length: ABOUT_MAX_SECTIONS + 5 }, (_, n) => text(`s${n}`)) });
    expect(many.sections.filter((section) => section.kind === "text")).toHaveLength(ABOUT_MAX_SECTIONS);
  });

  it("reads a section ticked to follow the club's file as the file's text now, whatever the row kept, and as itself again (§1102)", () => {
    const kept = (id: string, followsFile: unknown) => ({ kind: "text", id, visible: true, title: { ro: "Istoria", en: "History" }, body: pair("Vechi.", "Old."), followsFile });
    const settings = parseAboutPageSettings({ sections: [kept("origins", true), kept("press", "yes"), kept("own", true)] });
    expect(settings.sections).toEqual([
      { ...kept("origins", true), body: { ro: seededTimeline("ro"), en: seededTimeline("en") } },
      // Only `true` is the tick; a section the file tells nothing for keeps its own words and follows nothing.
      kept("press", undefined),
      kept("own", undefined),
      FACTS,
    ]);
    expect(settings.sections[1]).not.toHaveProperty("followsFile");
    expect(settings.sections[2]).not.toHaveProperty("followsFile");
    expect(parseAboutPageSettings(JSON.parse(JSON.stringify(settings)))).toEqual(settings);
  });

  it("reads its own answer as itself — the cache's copy is read again (§447)", () => {
    for (const value of [{}, { status: "PUBLISHED", version: 2, body: pair("A", "B") }, { sections: [{ kind: "facts", id: "facts", visible: true, title: NO_TITLE }] }]) {
      const once = parseAboutPageSettings(value);
      expect(parseAboutPageSettings(JSON.parse(JSON.stringify(once)))).toEqual(once);
    }
  });

  it("shows in a language what is on the site and says something there; the facts named by the club or by the page", () => {
    const settings = parseAboutPageSettings({
      sections: [
        { kind: "text", id: "a", visible: true, title: { ro: "Cine suntem", en: "Who we are" }, body: pair("Ro", "En") },
        { kind: "text", id: "hidden", visible: false, title: NO_TITLE, body: pair("Ro", "En") },
        { kind: "text", id: "ro-only", visible: true, title: NO_TITLE, body: { ro: doc("Doar română"), en: EMPTY_DOC } },
        { kind: "facts", id: "facts", visible: true, title: NO_TITLE },
      ],
    });
    expect(aboutSectionsShown(settings, "en")).toEqual([
      { kind: "text", id: "a", title: "Who we are", body: doc("En") },
      { kind: "facts", id: "facts", title: null },
    ]);
    expect(aboutSectionsShown(settings, "ro").map((section) => section.id)).toEqual(["a", "ro-only", "facts"]);
    // The database did not answer: the facts alone.
    expect(aboutSectionsShown(null, "ro")).toEqual([{ kind: "facts", id: "facts", title: null }]);
  });
});

describe("§1065 the form's cards", () => {
  it("reads «Transformă în text la salvare» on the facts' card alone (§1071)", () => {
    const form = new FormData();
    form.set("about[0].id", "facts");
    form.set("about[0].toText", "on");
    form.set("about[1].id", "b");
    form.set("about[1].bodyRoBody", JSON.stringify(doc("Ro")));
    form.set("about[1].bodyEnBody", JSON.stringify(doc("En")));
    form.set("about[1].toText", "on");
    const [facts, text] = aboutPageFieldsSchema.parse({ rows: aboutRowsOf(form) });
    expect(facts).toEqual({ index: 0, kind: "facts", id: "facts", remove: false, visible: false, title: NO_TITLE, toText: true });
    expect(text).toEqual({ index: 1, kind: "text", id: "b", remove: false, visible: false, title: NO_TITLE, body: pair("Ro", "En"), fromFile: false });
  });

  it("reads «Ia textul din fișierul clubului la salvare» on a saved text card alone, its emptied text then not refused (§1087)", () => {
    const form = new FormData();
    form.set("about[0].id", "origins");
    form.set("about[0].fromFile", "on");
    form.set("about[1].titleRo", "Nou");
    form.set("about[1].titleEn", "New");
    form.set("about[1].fromFile", "on");
    const parsed = aboutPageFieldsSchema.safeParse({ rows: aboutRowsOf(form) });
    // A new card has nothing in the file to take: its text is required in both languages, as ever.
    expect(parsed.success).toBe(false);
    expect(parsed.error?.issues.map((issue) => issue.path)).toEqual([
      ["rows", 1, "bodyRoBody"],
      ["rows", 1, "bodyEnBody"],
    ]);
    form.delete("about[1].titleRo");
    form.delete("about[1].titleEn");
    expect(aboutPageFieldsSchema.parse({ rows: aboutRowsOf(form) })).toEqual([
      { index: 0, kind: "text", id: "origins", remove: false, visible: false, title: NO_TITLE, body: { ro: EMPTY_DOC, en: EMPTY_DOC }, fromFile: true },
    ]);
  });

  it("reads the cards by their index, a hole an empty card, past the limit never read", () => {
    const form = new FormData();
    form.set("about[2].titleRo", "Titlu");
    form.set("about[0].id", "facts");
    form.set("about[0].visible", "on");
    form.set(`about[${ABOUT_MAX_SECTIONS + 2}].titleRo`, "Prea departe");
    form.set("about[x].titleRo", "Nu");
    form.set("faq[1].questionRo", "Alta");
    expect(aboutRowsOf(form)).toEqual([{ id: "facts", visible: "on" }, {}, { titleRo: "Titlu" }]);
  });

  it("reads an arrow as a card's index and a direction, anything else as no move", () => {
    expect(parseAboutMove("3:up")).toEqual({ index: 3, direction: "up" });
    expect(parseAboutMove("12:down")).toEqual({ index: 12, direction: "down" });
    for (const value of ["", "3", "up", "-1:up", "3:left", "123:up", null, undefined]) expect(parseAboutMove(value)).toBeNull();
  });
});

describe("§1063 the facts' section: what the page states by itself", () => {
  beforeEach(() => {
    shown = { ...DEFAULT_CLUB_IDENTITY_SHOWN };
  });

  const keys = async () => (await aboutRoots("ro")).facts.map((fact) => fact.key);
  const valueOf = async (key: string, locale: "ro" | "en" = "ro") => (await aboutRoots(locale)).facts.find((fact) => fact.key === key)?.value;

  it("states every fact it knows, in order, the CIF bare and the day in the page's language; the seat untyped nowhere", async () => {
    expect(await keys()).toEqual(["club", "firstRun", "association", "cif", "founded", "founder", "president"]);
    expect(await valueOf("association")).toBe("Asociația Exemplu");
    expect(await valueOf("cif")).toBe("00000000");
    expect(await valueOf("founded", "ro")).toBe("2 ianuarie 2020");
    expect(await valueOf("founded", "en")).toBe("2 January 2020");
    expect(await valueOf("founder")).toBe("Ana Exemplu");
    expect(await valueOf("president")).toBe("Ion Exemplu");
    expect(foundedDay("ro", new Date("2025-07-23T00:00:00Z"))).toBe("23 iulie 2025");
  });

  it("states the club's first run after the club: its day linked to the run's page, and that the club was born on it (§1101)", async () => {
    expect((await aboutRoots("ro")).facts[1]).toEqual({ key: "firstRun", value: "22 mai 2019", href: "https://example.org/prima-alergare", note: "ziua în care a luat naștere clubul" });
    expect((await aboutRoots("en")).facts[1]).toEqual({ key: "firstRun", value: "22 May 2019", href: "https://example.org/prima-alergare", note: "the day the club was born" });
    // As a text of the editor, the note after the day, with or without its link.
    const line = (fact: { key: "firstRun"; value: string; href?: string; note: string }) => lines({ content: [factsDoc("ro", { statement: null, facts: [fact] }).content?.[0]] });
    expect(line({ key: "firstRun", value: "22 mai 2019", href: "https://example.org/prima-alergare", note: "ziua în care a luat naștere clubul" })).toEqual(["Prima alergare: 22 mai 2019, ziua în care a luat naștere clubul"]);
    expect(line({ key: "firstRun", value: "22 mai 2019", note: "ziua în care a luat naștere clubul" })).toEqual(["Prima alergare: 22 mai 2019, ziua în care a luat naștere clubul"]);
  });

  it("names the president the club typed before the file's, and none where the club unticked it for its pages", async () => {
    shown = { ...shown, presidentName: "Maria Exemplu" };
    expect(await valueOf("president")).toBe("Maria Exemplu");
    shown = { ...shown, president: ["home", "contact", "footer"] };
    expect(await keys()).not.toContain("president");
  });

  it("states the association, its CIF and the club's paragraph only while the name is ticked for the club's pages", async () => {
    expect((await aboutRoots("ro")).statement).toContain("Asociația Exemplu");
    shown = { ...shown, name: ["home", "footer"] };
    const unticked = await aboutRoots("ro");
    expect(unticked.statement).toBeNull();
    expect(unticked.facts.map((fact) => fact.key)).toEqual(["club", "firstRun", "founded", "founder", "president"]);
  });

  it("states the seat the club typed only where it ticked «Sediul» for the club's pages — a seat is often a person's home", async () => {
    shown = { ...shown, seatAddress: "Strada Exemplu 1", seat: ["contact"] };
    expect(await keys()).not.toContain("seat");
    shown = { ...shown, seat: ["contact", "pages"] };
    expect(await valueOf("seat")).toBe("Strada Exemplu 1");
  });

  it("writes the card as a text of the site's editor — the statement, each fact named in bold, Strava linked (§1071)", () => {
    const roots = {
      statement: "Clubul e al asociației.",
      facts: [
        { key: "club" as const, value: "Clubul Exemplu (CE)" },
        { key: "strava" as const, value: "Clubul Exemplu", href: "https://www.strava.com/clubs/exemplu", note: "administrat de Ana Exemplu" },
      ],
    };
    const built = factsDoc("ro", roots);
    expect(built.content?.[0]).toEqual({ type: "paragraph", content: [{ type: "text", text: "Clubul e al asociației." }] });
    expect(lines({ content: [built.content?.[1]] })).toEqual(["Clubul: Clubul Exemplu (CE)", "Pe Strava: Clubul Exemplu, administrat de Ana Exemplu"]);
    expect(JSON.stringify(built)).toContain('{"type":"text","text":"Clubul Exemplu","marks":[{"type":"link","attrs":{"href":"https://www.strava.com/clubs/exemplu"}}]}');
    expect(richTextSchema.safeParse(built).success).toBe(true);
    // No statement: the list alone, each name in the page's language, bold.
    expect(factsDoc("en", { statement: null, facts: [{ key: "founded", value: "2 January 2020" }] })).toEqual({
      type: "doc",
      content: [
        {
          type: "bulletList",
          content: [{ type: "listItem", content: [{ type: "paragraph", content: [{ type: "text", text: "Association founded on", marks: [{ type: "bold" }] }, { type: "text", text: ": 2 January 2020" }] }] }],
        },
      ],
    });
  });

  it("ends with the club on Strava, linked to the footer's own address, only while that is set (§565: the one list)", async () => {
    const { env } = await import("@/shared/config/env");
    expect(await keys()).not.toContain("strava");
    env.CLUB_STRAVA_URL = "https://www.strava.com/clubs/exemplu";
    try {
      expect((await aboutRoots("en")).facts.at(-1)).toEqual({ key: "strava", value: CLUB_NAME, href: "https://www.strava.com/clubs/exemplu", note: "run by Ana Exemplu" });
      expect((await aboutRoots("ro")).facts.at(-1)?.note).toBe("administrat de Ana Exemplu");
    } finally {
      env.CLUB_STRAVA_URL = undefined;
    }
  });

  it("says who runs the club on Strava only in both languages — never one language's words for the other (§352)", () => {
    expect(clubStravaNote({ ro: " administrat de Ana ", en: " run by Ana " })).toEqual({ ro: "administrat de Ana", en: "run by Ana" });
    for (const words of [{ ro: "administrat de Ana" }, { en: "run by Ana" }, { ro: "administrat de Ana", en: "  " }, {}]) expect(clubStravaNote(words)).toBeNull();
  });
});

describe("§1065 «Cronologie»: the club's file, written once as the section's first text", () => {
  it("lists the steps oldest first under each year's heading, each day bold without its year, its words linked to the page that shows it (§1078)", () => {
    const day = (text: string) => ({ type: "text", text, marks: [{ type: "bold" }] });
    const item = (...content: unknown[]) => ({ type: "listItem", content: [{ type: "paragraph", content }] });
    const year = (text: string) => ({ type: "heading", attrs: { level: 3 }, content: [{ type: "text", text }] });
    expect(originsDoc("ro")).toEqual({
      type: "doc",
      content: [
        year("2018"),
        { type: "bulletList", content: [item(day("15 noiembrie"), { type: "text", text: ": Grupul" })] },
        year("2019"),
        {
          type: "bulletList",
          content: [
            item(day("22 mai"), { type: "text", text: ": " }, { type: "text", text: "Prima alergare", marks: [{ type: "link", attrs: { href: "https://example.org/prima-alergare" } }] }),
          ],
        },
        year("2021"),
        {
          type: "bulletList",
          content: [
            item(day("14 februarie"), { type: "text", text: ": " }, { type: "text", text: "Pagina grupului", marks: [{ type: "link", attrs: { href: "https://www.example.test/grupul" } }] }),
          ],
        },
      ],
    });
    // A document the editor itself would write, so the club edits it as any other text.
    expect(richTextSchema.safeParse(originsDoc("ro")).success).toBe(true);
    expect(richTextSchema.safeParse(originsDoc("en")).success).toBe(true);
    expect(lines(originsDoc("en"))).toEqual(["15 November: The group", "22 May: The first run", "14 February: The group's page"]);
    // No site's name after a link, no quote under a step (§1078).
    expect(JSON.stringify(originsDoc("ro"))).not.toMatch(/\(example\.|"italic"/);
    // A club whose file tells none: nothing to seed.
    expect(originsDoc("ro", [])).toEqual(EMPTY_DOC);
  });

  it("keeps a step only whole: a day that exists, an https address with no credentials or none, its words in both languages", () => {
    const whole = { on: "2023-05-22", url: "https://example.org/a", ro: "Primul", en: "The first" };
    expect(clubOrigins([whole])).toEqual([
      { on: "2023-05-22", day: new Date("2023-05-22T12:00:00Z"), landmark: false, url: "https://example.org/a", title: null, words: { ro: "Primul", en: "The first" } },
    ]);
    // A quote a file still writes is read as nothing (§1078): never a hole, never shown.
    const quoted = [{ ...whole, quote: { ro: "Am pornit." } }] as unknown as ClubLegalClauses["origins"];
    expect(clubOrigins(quoted)).toEqual(clubOrigins([whole]));
    // A title is the linked page's own: kept trimmed; blank, or with no page to link, a hole (§1070).
    expect(clubOrigins([{ ...whole, title: " Pagina " }])[0].title).toBe("Pagina");
    for (const step of [{ ...whole, title: "  " }, { ...whole, url: undefined, title: "Pagina" }]) expect(clubOrigins([step])).toEqual([]);
    // A landmark is `true` or `false`, or not said; anything else is a hole.
    expect(clubOrigins([{ ...whole, landmark: true }])[0].landmark).toBe(true);
    expect(clubOrigins([{ ...whole, landmark: false }])[0].landmark).toBe(false);
    for (const landmark of ["true", 1, null]) expect(clubOrigins([{ ...whole, landmark }] as unknown as ClubLegalClauses["origins"]), String(landmark)).toEqual([]);
    for (const on of ["2023-02-30", "2023-5-22", "22.05.2023", "", undefined]) expect(clubOrigins([{ ...whole, on }]), String(on)).toEqual([]);
    // No address is a step of the club's own word; an address that is not a safe https one is a hole.
    expect(clubOrigins([{ ...whole, url: undefined }])[0].url).toBeNull();
    const refused = ["http://example.org/a", "javascript:alert(1)", "https://user:secret@example.org/a", "https://localhost/a", "example.org/a", ""];
    for (const url of refused) expect(clubOrigins([{ ...whole, url }]), String(url)).toEqual([]);
    for (const words of [{ en: undefined }, { ro: "  " }, { ro: undefined, en: undefined }]) expect(clubOrigins([{ ...whole, ...words }])).toEqual([]);
    expect(clubOrigins([{}])).toEqual([]);
    expect(clubOrigins([])).toEqual([]);
  });

  it("names the association and its CIF from the environment, never the file (§1068), and leaves out a step naming one unset", () => {
    const founded = clubOrigins([
      { on: "2020-01-02", ro: "Se înființează asociația: „{legalName}”, CIF {cif}", en: "The association is founded: “{legalName}”, CIF {cif}" },
      { on: "2018-11-15", ro: "Grupul", en: "The group" },
    ]);
    // The environment's, as this file sets it: «CIF 00000000» written bare, as the facts' section writes it.
    expect(lines(originsDoc("ro", founded))).toEqual(["15 noiembrie: Grupul", "2 ianuarie: Se înființează asociația: „Asociația Exemplu”, CIF 00000000"]);
    expect(lines(originsDoc("en", founded))).toEqual(["15 November: The group", "2 January: The association is founded: “Asociația Exemplu”, CIF 00000000"]);
    // A fact unset: the step naming it is left out, in both languages alike, and the others stay — its year's heading with it.
    for (const facts of [{ legalName: null, cif: "00000000" }, { legalName: "Asociația Exemplu", cif: null }]) {
      expect(lines(originsDoc("ro", founded, facts))).toEqual(["15 noiembrie: Grupul"]);
      expect(lines(originsDoc("en", founded, facts))).toEqual(["15 November: The group"]);
      expect(originsDoc("ro", founded, facts).content).toHaveLength(2);
    }
    // One language naming a fact the other does not: the step goes from both, so neither page tells a step the other does not.
    const lopsided = clubOrigins([{ on: "2020-01-02", ro: "Asociația, CIF {cif}", en: "The association" }]);
    expect(originsDoc("en", lopsided, { legalName: "Asociația Exemplu", cif: null })).toEqual(EMPTY_DOC);
  });

  it("names the site's domain from the environment, in a step's words and its address, and leaves the step out without one (§1079)", () => {
    const lookup = "https://lookup.example.test/whois?name={domain}";
    const bought = clubOrigins([
      { on: "2020-01-02", url: lookup, title: "WHOIS", ro: "Se cumpără domeniul {domain} (WHOIS) pentru „{legalName}”", en: "The domain {domain} (WHOIS) is bought for “{legalName}”" },
      { on: "2018-11-15", ro: "Grupul", en: "The group" },
    ]);
    // The real site's, as this file sets it, without its `www.`: the words and the lookup's address both name it.
    expect(lines(originsDoc("ro", bought))).toEqual(["15 noiembrie: Grupul", "2 ianuarie: Se cumpără domeniul exemplu.test (WHOIS) pentru „Asociația Exemplu”"]);
    expect(JSON.stringify(originsDoc("en", bought))).toContain('"text":"WHOIS","marks":[{"type":"link","attrs":{"href":"https://lookup.example.test/whois?name=exemplu.test"}}]');
    // Named in the address's path, which an address parser writes as `%7Bdomain%7D`: filled all the same (§1130).
    const byPath = clubOrigins([{ on: "2020-01-02", url: "https://lookup.example.test/whois/{domain}", title: "WHOIS", ro: "Domeniul (WHOIS)", en: "The domain (WHOIS)" }]);
    expect(JSON.stringify(originsDoc("ro", byPath))).toContain('"href":"https://lookup.example.test/whois/exemplu.test"');
    // No domain: the step goes from both languages, the others stay.
    for (const domain of [null, undefined]) expect(lines(originsDoc("en", bought, { legalName: "Asociația Exemplu", cif: "00000000", domain }))).toEqual(["15 November: The group"]);
    // An address naming it alone leaves the step out as well: never a link to nowhere.
    const onlyAddress = clubOrigins([{ on: "2020-01-02", url: lookup, ro: "Domeniul", en: "The domain" }]);
    expect(originsDoc("ro", onlyAddress, { legalName: null, cif: null })).toEqual(EMPTY_DOC);
    // The real site's host, never a developer's machine: production's own address, or QA's `PRODUCTION_SITE_URL`.
    expect(siteDomain("https://www.exemplu.test")).toBe("exemplu.test");
    expect(siteDomain("https://qa.exemplu.test/")).toBe("qa.exemplu.test");
    for (const address of ["http://localhost:47821", "http://127.0.0.1:3000", "http://[::1]:3000", "", undefined, "nu e o adresă"]) {
      expect(siteDomain(address), String(address)).toBeNull();
    }
  });

  it("writes a landmark bold from its day to its end, its link kept, among the steps written as ever (§1069)", () => {
    const steps = clubOrigins([
      { on: "2018-11-15", ro: "Grupul", en: "The group" },
      { on: "2020-01-02", landmark: true, ro: "Asociația", en: "The association" },
      { on: "2021-02-14", landmark: true, url: "https://www.example.test/grupul", ro: "Pagina grupului", en: "The group's page" },
    ]);
    const bold = { type: "bold" };
    const list = (...content: unknown[]) => ({ type: "bulletList", content: [{ type: "listItem", content: [{ type: "paragraph", content }] }] });
    const built = originsDoc("ro", steps).content;
    expect(built?.[1]).toEqual(list({ type: "text", text: "15 noiembrie", marks: [bold] }, { type: "text", text: ": Grupul" }));
    expect(built?.[3]).toEqual(list({ type: "text", text: "2 ianuarie: Asociația", marks: [bold] }));
    expect(built?.[5]).toEqual(
      list(
        { type: "text", text: "14 februarie: ", marks: [bold] },
        { type: "text", text: "Pagina grupului", marks: [bold, { type: "link", attrs: { href: "https://www.example.test/grupul" } }] },
      ),
    );
    expect(richTextSchema.safeParse(originsDoc("en", steps)).success).toBe(true);
  });

  it("links a page's own title alone, quoted — in place where the words name it so, else after them (§1070, §1078)", () => {
    const link = { type: "link", attrs: { href: "https://www.example.test/cursa" } };
    const after = clubOrigins([{ on: "2020-05-01", url: "https://www.example.test/cursa", title: "Cursa", ro: "Prima", en: "The first" }]);
    expect(originsDoc("ro", after).content?.[1]).toEqual({
      type: "bulletList",
      content: [
        {
          type: "listItem",
          content: [
            {
              type: "paragraph",
              content: [
                { type: "text", text: "1 mai", marks: [{ type: "bold" }] },
                { type: "text", text: ": Prima: " },
                { type: "text", text: "„Cursa”", marks: [link] },
              ],
            },
          ],
        },
      ],
    });
    expect(lines(originsDoc("en", after))).toEqual(["1 May: The first: “Cursa”"]);
    // The words name the title in the language's own marks: the link is there, the words around it stay.
    const inPlace = clubOrigins([{ on: "2020-05-01", url: "https://www.example.test/cursa", title: "Cursa", ro: "Prima „Cursa”, pe Tâmpa", en: "The first “Cursa”, on Tâmpa" }]);
    expect(originsDoc("ro", inPlace).content?.[1]).toMatchObject({
      content: [{ content: [{ content: [{ text: "1 mai" }, { text: ": Prima " }, { text: "„Cursa”", marks: [link] }, { text: ", pe Tâmpa" }] }] }],
    });
    expect(lines(originsDoc("en", inPlace))).toEqual(["1 May: The first “Cursa”, on Tâmpa"]);
    // The other language's marks are not the title's: in the English words „Cursa” is the title named bare, linked there with
    // the marks left around it, never written twice (§1079).
    const otherMarks = clubOrigins([{ on: "2020-05-01", url: "https://www.example.test/cursa", title: "Cursa", ro: "„Cursa”", en: "„Cursa”" }]);
    expect(lines(originsDoc("en", otherMarks))).toEqual(["1 May: „Cursa”"]);
    expect(originsDoc("en", otherMarks).content?.[1]).toMatchObject({
      content: [{ content: [{ content: [{ text: "1 May" }, { text: ": „" }, { text: "Cursa", marks: [link] }, { text: "”" }] }] }],
    });
    // A title the words name bare, as a lookup's name, is linked there (§1079); where they name it both ways, the quoted one.
    const bare = clubOrigins([{ on: "2020-05-01", url: "https://www.example.test/cursa", title: "WHOIS", ro: "Domeniul (WHOIS)", en: "The domain (WHOIS)" }]);
    expect(originsDoc("ro", bare).content?.[1]).toMatchObject({
      content: [{ content: [{ content: [{ text: "1 mai" }, { text: ": Domeniul (" }, { text: "WHOIS", marks: [link] }, { text: ")" }] }] }],
    });
    const both = clubOrigins([{ on: "2020-05-01", url: "https://www.example.test/cursa", title: "Cursa", ro: "Cursa, adică „Cursa”", en: "Cursa, that is “Cursa”" }]);
    expect(originsDoc("en", both).content?.[1]).toMatchObject({
      content: [{ content: [{ content: [{ text: "1 May" }, { text: ": Cursa, that is " }, { text: "“Cursa”", marks: [link] }] }] }],
    });
  });

  it("writes the events on the line at their days, each named by its event in italic, one told left out (§1070, §1083)", () => {
    const groups = clubEventGroups([
      { ro: "Crosul", en: "The run", steps: [{ on: "2021-10-11", url: "https://www.example.test/cros", title: "Crosul", ro: "Prima ediție", en: "The first edition" }] },
      { ro: "Asociația", en: "The association", steps: [{ on: "2020-01-02", ro: "CIF {cif}", en: "CIF {cif}" }] },
    ]);
    const steps = clubOrigins([{ on: "2021-10-11", ro: "Grupul", en: "The group" }]);
    const built = originsDoc("ro", steps, { legalName: null, cif: "00000000" }, groups);
    // Oldest first, among the club's own steps, its own first on a day both have.
    expect(lines(built)).toEqual(["2 ianuarie: Asociația – CIF 00000000", "11 octombrie: Grupul", "11 octombrie: Crosul – Prima ediție: „Crosul”"]);
    expect(JSON.stringify(built)).toContain('{"type":"text","text":"Crosul","marks":[{"type":"italic"}]}');
    expect(richTextSchema.safeParse(built).success).toBe(true);
    // An event's step naming a fact that is unset goes alone; no events, the club's own steps alone.
    expect(lines(originsDoc("en", steps, { legalName: null, cif: null }, groups))).toEqual(["11 October: The group", "11 October: The run – The first edition: “Crosul”"]);
    expect(originsDoc("ro", steps, { legalName: null, cif: null })).toEqual(originsDoc("ro", steps, { legalName: null, cif: null }, []));
    // An event of editions numbers its steps in their order, an edition left out keeping its number (§1085).
    const runs = clubEventGroups([
      {
        ro: "Crosul",
        en: "The run",
        editions: true,
        steps: [
          { on: "2021-10-11", ro: "Pe Tâmpa", en: "On Tâmpa" },
          { on: "2020-10-10", ro: "CIF {cif}", en: "CIF {cif}" },
          { on: "2022-10-12", ro: "La lac", en: "At the lake" },
        ],
      },
    ]);
    expect(lines(originsDoc("ro", [], { legalName: null, cif: null }, runs))).toEqual(["11 octombrie: Crosul (ediția 2) – Pe Tâmpa", "12 octombrie: Crosul (ediția 3) – La lac"]);
    expect(lines(originsDoc("en", [], { legalName: null, cif: "1" }, runs))).toEqual(["10 October: The run (edition 1) – CIF 1", "11 October: The run (edition 2) – On Tâmpa", "12 October: The run (edition 3) – At the lake"]);
    expect(groups.some((group) => "editions" in group)).toBe(false);
    // The page seeds the club file's steps and events on one line.
    expect(lines(seededTimeline("en"))).toEqual(["15 November: The group", "22 May: The first run", "1 May: Runs – The first: “Cursa”", "14 February: The group's page"]);
    // A category is whole: its title in both languages and a whole step at least; a step with a hole goes alone.
    const step = { on: "2021-10-11", ro: "Prima", en: "The first" };
    expect(clubEventGroups([{ ro: "Crosul", steps: [step] }, { ro: "Crosul", en: "The run", steps: [] }, { ro: "Crosul", en: "The run" }])).toEqual([]);
    expect(clubEventGroups([{ ro: "Crosul", en: "The run", steps: [step, { ...step, on: "2021-02-30" }] }])[0].steps).toHaveLength(1);
    expect(CLUB_EVENTS).toHaveLength(1);
  });

  it("writes the press as one list, each event in bold over its sources' line, « · » between them, one told left out (§1078)", () => {
    const groups = clubEventGroups([
      {
        ro: "Crosul aniversar",
        en: "The anniversary run",
        steps: [
          { on: "2026-11-21", url: "https://news.example.test/b", ro: "Ziarul B", en: "Ziarul B" },
          { on: "2026-11-20", url: "https://news.example.test/a", ro: "Ziarul A", en: "Ziarul A" },
          { on: "2026-11-22", ro: "Radio {legalName}", en: "Radio {legalName}" },
        ],
      },
      { ro: "Asociația", en: "The association", steps: [{ on: "2020-01-02", ro: "CIF {cif}", en: "CIF {cif}" }] },
    ]);
    const built = pressDoc("ro", groups, { legalName: null, cif: null });
    // Oldest first, as the file's sources are read; a source naming an unset fact gone alone, an event with none left out.
    expect(built.content).toHaveLength(1);
    expect(built.content?.[0]).toEqual({
      type: "bulletList",
      content: [
        {
          type: "listItem",
          content: [
            { type: "paragraph", content: [{ type: "text", text: "Crosul aniversar", marks: [{ type: "bold" }] }] },
            {
              type: "paragraph",
              content: [
                { type: "text", text: "Ziarul A", marks: [{ type: "link", attrs: { href: "https://news.example.test/a" } }] },
                { type: "text", text: ", 20 noiembrie 2026 · " },
                { type: "text", text: "Ziarul B", marks: [{ type: "link", attrs: { href: "https://news.example.test/b" } }] },
                { type: "text", text: ", 21 noiembrie 2026" },
              ],
            },
          ],
        },
      ],
    });
    expect(richTextSchema.safeParse(built).success).toBe(true);
    // A source with no page is its name, unlinked; the facts set, every event is there.
    const told = pressDoc("en", groups, { legalName: "Asociația Exemplu", cif: "00000000" });
    expect(lines(told)).toEqual(["The anniversary run", "The association"]);
    expect(JSON.stringify(told)).toContain('"text":", 21 November 2026 · Radio Asociația Exemplu, 22 November 2026"');
    expect(pressDoc("ro", [])).toEqual(EMPTY_DOC);
  });

  it("holds the club's own file to every step it writes — a typo never hides a step in silence", () => {
    const written = (clubLegal as ClubLegalClauses).origins ?? [];
    expect(clubOrigins()).toHaveLength(written.length);
    // Its events (§1070) and its articles by event (§1069, §1075): every category whole and every step in it.
    for (const categories of [(clubLegal as ClubLegalClauses).events ?? [], (clubLegal as ClubLegalClauses).press ?? []]) {
      expect(clubEventGroups(categories)).toHaveLength(categories.length);
      for (const category of categories) expect(clubOrigins(category.steps ?? []), category.ro).toHaveLength(category.steps?.length ?? 0);
    }
    // With the association's facts and the site's domain set, every step is told and nothing is left to fill: only `{legalName}`,
    // `{cif}` and `{domain}` are (§1079).
    const told = { ro: originsDoc("ro", clubOrigins()), en: originsDoc("en", clubOrigins()) };
    expect(lines(told.ro)).toHaveLength(written.length);
    expect(lines(told.en)).toHaveLength(written.length);
    expect(JSON.stringify(told)).not.toMatch(/\{\w+\}|%7B\w+%7D/i);
    // With its events on the same line (§1083): every step of theirs told too.
    const events = clubEventGroups((clubLegal as ClubLegalClauses).events ?? []);
    expect(lines(originsDoc("ro", clubOrigins(), undefined, events))).toHaveLength(written.length + events.flatMap((group) => group.steps).length);
    // Its press (§1078): every event there, and each source's words its publication's name alone — no title, no quote.
    const press = (clubLegal as ClubLegalClauses).press ?? [];
    expect(lines(pressDoc("ro", clubEventGroups(press)))).toHaveLength(press.length);
    for (const source of press.flatMap((event) => event.steps ?? [])) expect(Object.keys(source).sort(), source.ro).toEqual(["en", "on", "ro", "url"]);
  });
});
