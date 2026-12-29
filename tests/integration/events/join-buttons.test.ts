import { createFormatter, createTranslator } from "next-intl";
import { createElement, type ReactNode } from "react";
import { renderToReadableStream } from "react-dom/server";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { eventTranslations, events } from "@/db/schema/events";
import { datedOrNull } from "@/modules/events/domain/dated";
import { findPublishedEventBySlug } from "@/modules/events/repository";
import en from "../../../messages/en.json";
import ro from "../../../messages/ro.json";
import { createTestDatabase, resetTables, type TestDatabase } from "../../helpers/db";

/**
 * §1094 — the owner, 2026-12-09: «Also on the event card I need to make it more obvious to register and sign the declaration, and mark
 * you as "going" in general I want to make it more obvious to "Join" and sign the declaration». A card whose page offers «Vin!» (`readPublicComing`)
 * or the signing button (`readDeclarationDoors`) wears them as its first buttons: «Vin!» to the page's `#vin`, «Semnează declarația» to the
 * signing page. A series card wears them for the date it shows. The listing decides once for the page; a card never asks the database.
 */
const messages = { ro, en };
let language: "ro" | "en" = "ro";
const state = vi.hoisted(() => ({ db: undefined as unknown }));

vi.mock("next/cache", () => ({ revalidatePath: () => {}, revalidateTag: () => {}, unstable_cache: (fn: unknown) => fn }));
vi.mock("@/db/client", () => ({ getDb: () => state.db }));
vi.mock("next-intl/server", () => ({
  setRequestLocale: () => {},
  getLocale: async () => language,
  getFormatter: async () => createFormatter({ locale: language, timeZone: "Europe/Bucharest" }),
  getTranslations: async (arg?: string | { locale?: "ro" | "en"; namespace: string }) => {
    const locale = typeof arg === "object" && arg.locale ? arg.locale : language;
    const namespace = typeof arg === "string" ? arg : arg?.namespace;
    return createTranslator({ locale, messages: messages[locale] as never, namespace: namespace as never });
  },
}));
/** The locale-aware link, as a plain anchor: the event's page is `/<locale>/evenimente/<slug>`, its signing page `…/declaratie`. */
vi.mock("@/i18n/navigation", () => {
  const path = (href: { pathname?: string; params?: { slug?: string } }) =>
    `/${language}/evenimente/${href.params?.slug ?? ""}${href.pathname?.endsWith("/declaration") ? "/declaratie" : ""}`;
  return {
    getPathname: ({ href }: { href: { pathname?: string; params?: { slug?: string } } }) => path(href),
    Link: ({ href, children, className }: { href: { pathname?: string; params?: { slug?: string } }; children: ReactNode; className?: string }) =>
      createElement("a", { href: path(href), className }, children),
  };
});

const { default: EventCard } = await import("@/modules/events/ui/EventCard");
const { default: ListingCard } = await import("@/modules/events/ui/ListingCard");
const { default: JoinButtons } = await import("@/modules/events/ui/JoinButtons");

const NOW = new Date("2026-10-20T10:00:00.000Z");
const DAY = 86_400_000;

let db: TestDatabase;
let close: () => Promise<void>;
beforeAll(async () => {
  ({ db, close } = await createTestDatabase());
  state.db = db;
});
afterAll(async () => close());
beforeEach(async () => {
  await resetTables(db);
  language = "ro";
});

async function seed(slug: string, startsAt = new Date(NOW.getTime() + 2 * DAY)) {
  const [event] = await db
    .insert(events)
    .values({ type: "GROUP_RUN", startsAt, registrationMode: "NONE", rsvpEnabled: true, editorialStatus: "PUBLISHED", publishedAt: new Date(NOW.getTime() - DAY), locationName: "Parcul Tractorul" })
    .returning();
  await db.insert(eventTranslations).values([
    { eventId: event.id, locale: "ro", slug, title: "Alergarea de joi" },
    { eventId: event.id, locale: "en", slug: `${slug}-en`, title: "Thursday run" },
  ]);
  const found = await findPublishedEventBySlug(db, language, language === "ro" ? slug : `${slug}-en`);
  const dated = found ? datedOrNull(found) : null;
  if (!dated) throw new Error("the event did not publish");
  return dated;
}

async function markup(node: ReactNode): Promise<string> {
  const stream = await renderToReadableStream(node);
  await stream.allReady;
  return new Response(stream).text();
}
const withoutStyles = (html: string) => html.replace(/<style[^>]*>[\s\S]*?<\/style>/g, "");
/** The card's row of buttons, from its opening tag to the card's end. */
const buttonsOf = (html: string) => html.slice(html.indexOf('data-testid="card-buttons"'));

describe("§1094 «Vin!» and «Semnează declarația» on a card", () => {
  it("are the card's first buttons, to the page's #vin and to the signing page", async () => {
    const event = await seed("alergarea-de-joi");
    const html = withoutStyles(await markup(createElement(EventCard, { event, index: 0, now: NOW, offersGoing: true, offersDeclaration: true })));
    const row = buttonsOf(html);
    expect(row).toMatch(/href="\/ro\/evenimente\/alergarea-de-joi#vin"[^>]*>[\s\S]*?Vin și eu!</);
    expect(row).toMatch(/href="\/ro\/evenimente\/alergarea-de-joi\/declaratie"[^>]*>[\s\S]*?Semnează declarația</);
    expect(row.indexOf("#vin")).toBeLessThan(row.indexOf("/declaratie"));
  });

  it("say it in English", async () => {
    language = "en";
    const event = await seed("alergarea-de-joi");
    const html = withoutStyles(await markup(createElement(EventCard, { event, index: 0, now: NOW, offersGoing: true, offersDeclaration: true })));
    expect(buttonsOf(html)).toMatch(/href="\/en\/evenimente\/alergarea-de-joi-en#vin"/);
    expect(buttonsOf(html)).toMatch(/Sign the declaration</);
  });

  /*
    §1156 — the owner, 2026-12-29, of three of them one under another on a phone: «these buttons are way too big, I need them to fit on
    1 row», «in general these buttons are too big». A phone shows the short words, a wider screen the whole ones, and the link's name is
    the whole one on both; the button is drawn 34 pixels tall inside a link that keeps the 44 of BR-REQ-041-01 criterion 36.
  */
  it.each([
    ["ro", "Semnează declarația", "Semnează", "Album foto", "Album"],
    ["en", "Sign the declaration", "Sign", "Photo album", "Album"],
  ] as const)("show a phone fewer words and keep their whole name, on both kinds of card (%s)", async (locale, sign, signShort, album, albumShort) => {
    language = locale;
    const first = await seed("alergarea-de-joi");
    const second = await seed("alergarea-de-joi-2", new Date(NOW.getTime() + 7 * DAY));
    for (const members of [[first], [first, second]]) {
      const html = await markup(createElement(ListingCard, { members, index: 0, now: NOW, offersGoing: true, offersDeclaration: true, albumSlug: "album" }));
      const row = buttonsOf(withoutStyles(html));
      for (const [whole, short] of [[sign, signShort], [album, albumShort]]) {
        const link = row.match(new RegExp(`<a[^>]*aria-label="${whole}[^"]*"[^>]*>[\\s\\S]*?</a>`))?.[0] ?? "";
        expect(link, whole).toContain(`>${whole}</span>`);
        expect(link, whole).toContain(`>${short}</span>`);
      }
      const going = row.slice(0, row.indexOf("</a>"));
      const box = going.match(/<a class="[^"]*(css-[a-z0-9]+)/)?.[1];
      const drawn = going.match(/<span class="[^"]*(css-[a-z0-9]+)/)?.[1];
      expect(html).toMatch(new RegExp(`\\.${box}\\{[^}]*min-height:44px`));
      expect(html).toMatch(new RegExp(`\\.${drawn}\\{[^}]*min-height:34px`));
    }
  });

  it("are not drawn for a card whose page offers neither", async () => {
    const event = await seed("alergarea-de-joi");
    const html = withoutStyles(await markup(createElement(EventCard, { event, index: 0, now: NOW })));
    expect(html).not.toContain("card-buttons");
    expect(html).not.toContain("#vin");
    expect(html).not.toContain("/declaratie");
  });

  it("are worn by a series card for the date it shows", async () => {
    const first = await seed("alergarea-de-joi");
    const second = await seed("alergarea-de-joi-2", new Date(NOW.getTime() + 7 * DAY));
    const html = withoutStyles(await markup(createElement(ListingCard, { members: [first, second], index: 0, now: NOW, offersGoing: true, offersDeclaration: true })));
    const row = buttonsOf(html);
    expect(row).toMatch(/href="\/ro\/evenimente\/alergarea-de-joi#vin"/);
    expect(row).toMatch(/href="\/ro\/evenimente\/alergarea-de-joi\/declaratie"/);
  });
});

describe("§1094 the same two on the run's page, where a race's «Înscrie-te» stands", () => {
  it("are «Vin!» to the page's own #vin and «Semnează declarația» to the signing page", async () => {
    const html = withoutStyles(await markup(createElement(JoinButtons, { slug: "alergarea-de-joi", locale: "ro", going: true, declaration: true })));
    expect(html).toContain('data-testid="join-buttons"');
    expect(html).toMatch(/href="#vin"[^>]*>[\s\S]*?Vin și eu!</);
    expect(html).toMatch(/href="\/ro\/evenimente\/alergarea-de-joi\/declaratie"[^>]*>[\s\S]*?Semnează declarația</);
  });

  it("draw each alone, and nothing when the page offers neither", async () => {
    const going = withoutStyles(await markup(createElement(JoinButtons, { slug: "alergarea-de-joi", locale: "ro", going: true, declaration: false })));
    expect(going).toContain('href="#vin"');
    expect(going).not.toContain("/declaratie");
    const none = withoutStyles(await markup(createElement(JoinButtons, { slug: "alergarea-de-joi", locale: "ro", going: false, declaration: false })));
    expect(none).not.toContain("join-buttons");
  });
});
