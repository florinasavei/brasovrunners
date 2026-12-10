import { and, eq } from "drizzle-orm";
import sharp from "sharp";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { auditLogs } from "@/db/schema/audit-logs";
import { platformSettings } from "@/db/schema/platform-settings";
import { type StaffUser, staffUsers } from "@/db/schema/staff-users";
import {
  ABOUT_PAGE_SETTING_ENTITY_ID,
  ABOUT_PAGE_SETTING_KEY,
  type AboutPageSettings,
  type AboutSection,
  aboutFileText,
  aboutPageOnSite,
  aboutSectionsShown,
  readAboutPageSettings,
  saveAboutPage,
  setAboutPagePublished,
} from "@/modules/content/about/page-settings";
import { CLUB_EVENTS, CLUB_ORIGINS, CLUB_PRESS } from "@/modules/legal-documents/templates/club-facts";
import { EMPTY_DOC } from "@/modules/content/rich-text/domain/schema";
import { deleteMediaAsset, listMediaAssetsForAdmin, ORPHAN_ASSET_DAYS, sweepOrphanAssets } from "@/modules/media/references";
import { uploadBodyImage } from "@/modules/media/service";
import type { StaffRole } from "@/modules/staff-identity/domain/roles";
import { isDomainError } from "@/shared/errors/domain-error";
import { createTestDatabase, resetTables, type TestDatabase } from "../../helpers/db";

const doc = (text: string) => ({ type: "doc" as const, content: [{ type: "paragraph" as const, content: [{ type: "text" as const, text }] }] });
const pair = (ro: string, en: string) => ({ ro: doc(ro), en: doc(en) });
/** The club file's own sections, «Cronologie» — its steps and its events' (§1083) — and «În presă», where it writes any. */
const fromFile = [...(CLUB_ORIGINS.length > 0 || CLUB_EVENTS.length > 0 ? ["origins"] : []), ...(CLUB_PRESS.length > 0 ? ["press"] : [])];
/** The page's sections a row saved before them reads as, but for the club file's steps and articles, which are the club's own. */
const seeded = (ids: string[]) => [...ids.slice(0, ids.indexOf("facts") + 1), ...fromFile, ...ids.slice(ids.indexOf("facts") + 1)];

type Card = Record<string, string>;

/** The cards the screen posts for what it loaded, each a section's boxes as the editor holds them. */
function cardsOf(settings: AboutPageSettings): Card[] {
  return settings.sections.map((section: AboutSection) => ({
    id: section.id,
    titleRo: section.title.ro,
    titleEn: section.title.en,
    ...(section.kind === "text" ? { bodyRoBody: JSON.stringify(section.body.ro), bodyEnBody: JSON.stringify(section.body.en) } : {}),
    ...(section.visible ? { visible: "on" } : {}),
    // «Textul vine din fișierul clubului», ticked on a section that follows the club's file (§1102).
    ...(section.kind === "text" && section.followsFile ? { fromFile: "on" } : {}),
  }));
}

/** A card with «Textul vine din fișierul clubului» unticked, as the club unticks it to write the text itself (§1102). */
const untick = (card: Card): Card => Object.fromEntries(Object.entries(card).filter(([key]) => key !== "fromFile"));

/** A new card, as «Adaugă o secțiune» posts it. */
const newCard = (ro: string, en: string, extra: Card = {}): Card => ({ titleRo: "", titleEn: "", bodyRoBody: JSON.stringify(doc(ro)), bodyEnBody: JSON.stringify(doc(en)), ...extra });

describe("§1063 «Despre noi»: the standard page, its switch the Administrator's and, since §1065, its sections in both languages or neither", () => {
  let db: TestDatabase;
  let close: () => Promise<void>;
  const staff: Partial<Record<StaffRole, StaffUser>> = {};

  beforeAll(async () => {
    ({ db, close } = await createTestDatabase());
  });
  afterAll(async () => close());
  beforeEach(async () => {
    await resetTables(db);
    for (const role of ["CONTRIBUTOR", "COPYWRITER", "MODERATOR", "DEV", "ADMIN"] as const) {
      [staff[role]] = await db
        .insert(staffUsers)
        .values({ email: `${role.toLowerCase()}@dev.test`, displayName: role, role })
        .returning();
    }
  });

  const actor = (role: StaffRole) => staff[role] as StaffUser;
  const audits = (action: string) =>
    db.select().from(auditLogs).where(and(eq(auditLogs.entityId, ABOUT_PAGE_SETTING_ENTITY_ID), eq(auditLogs.action, action)));
  const refusal = (promise: Promise<unknown>) => promise.then(() => null, (error: unknown) => error);

  it("is a draft with nothing written while there is no row: off the site, the facts and the club file's steps alone", async () => {
    const settings = await readAboutPageSettings(db);
    expect(settings).toMatchObject({ status: "DRAFT", version: 1, movedFrom: { ro: null, en: null } });
    expect(aboutPageOnSite(settings)).toBe(false);
    expect(settings.sections.map((section) => section.id)).toEqual(seeded(["facts"]));
  });

  it("put on the site and taken off by an Administrator, each audited from → to; publishing leaves the version as it was", async () => {
    await setAboutPagePublished(db, { actor: actor("ADMIN"), published: true });
    const on = await readAboutPageSettings(db);
    expect(on).toMatchObject({ status: "PUBLISHED", version: 1 });
    expect(aboutPageOnSite(on)).toBe(true);
    const [published] = await audits("about_page.published");
    expect(published).toMatchObject({ actorStaffUserId: actor("ADMIN").id, metadataJson: { from: "DRAFT", to: "PUBLISHED" } });
    // Pressing for the state it is already in writes nothing.
    await setAboutPagePublished(db, { actor: actor("ADMIN"), published: true });
    expect(await audits("about_page.published")).toHaveLength(1);

    await setAboutPagePublished(db, { actor: actor("ADMIN"), published: false });
    expect(aboutPageOnSite(await readAboutPageSettings(db))).toBe(false);
    const [unpublished] = await audits("about_page.unpublished");
    expect(unpublished).toMatchObject({ metadataJson: { from: "PUBLISHED", to: "DRAFT" } });
  });

  /** A row saved before the page had sections (§1063): the club's text on top, nothing for «Rădăcini». */
  const legacyRow = () =>
    db.insert(platformSettings).values({
      key: ABOUT_PAGE_SETTING_KEY,
      value: { status: "PUBLISHED", version: 1, body: pair("Suntem clubul.", "We are the club."), roots: { ro: EMPTY_DOC, en: EMPTY_DOC }, movedFrom: { ro: "despre-noi", en: null } },
    });
  const save = (role: StaffRole, expectedVersion: number, rows: Card[], move: { index: number; direction: "up" | "down" } | null = null) =>
    saveAboutPage(db, { actor: actor(role), expectedVersion, rows, move });

  it("saves a row from before sections as the sections it read, adds, rewrites, moves, hides and deletes — auditing by id, never the words", async () => {
    await legacyRow();
    const loaded = await readAboutPageSettings(db);
    expect(loaded.sections.map((section) => section.id)).toEqual(seeded(["body", "facts"]));

    // A new section, on the site, under the rest: the first save writes the sections, the old texts gone from the row.
    const first = await save("ADMIN", 1, [...cardsOf(loaded), newCard("Echipa noastră.", "Our team.", { titleRo: "Echipa", titleEn: "The team", visible: "on" })]);
    expect(first).toMatchObject({ status: "PUBLISHED", version: 2, movedFrom: { ro: "despre-noi", en: null } });
    const added = first.sections.at(-1)!;
    expect(added).toMatchObject({ kind: "text", visible: true, title: { ro: "Echipa", en: "The team" }, body: pair("Echipa noastră.", "Our team.") });
    expect(added.id).toMatch(/^[0-9a-f-]{36}$/);
    const [row] = await db.select().from(platformSettings).where(eq(platformSettings.key, ABOUT_PAGE_SETTING_KEY));
    expect(Object.keys(row!.value as object).sort()).toEqual(["movedFrom", "sections", "status", "title", "version"]);
    const [created] = await audits("about_page.saved");
    expect(created).toMatchObject({
      actorStaffUserId: actor("ADMIN").id,
      metadataJson: { version: 2, sections: first.sections.length, created: [added.id], deleted: [], shown: [added.id], hidden: [], changed: [], moved: false },
    });
    expect(JSON.stringify(created!.metadataJson)).not.toMatch(/club|team|Echipa/i);

    // The arrow on the new card moves it above the one before it, and the words typed with it are kept.
    const cards = cardsOf(first);
    cards[0] = { ...cards[0], bodyRoBody: JSON.stringify(doc("Suntem un club.")), bodyEnBody: JSON.stringify(doc("We are a club.")) };
    const moved = await save("ADMIN", 2, cards, { index: cards.length - 1, direction: "up" });
    expect(moved.sections.map((section) => section.id)).toEqual([...first.sections.slice(0, -2), added, first.sections.at(-2)!].map((section) => section.id));
    expect(moved.sections[0]).toMatchObject({ id: "body", body: pair("Suntem un club.", "We are a club.") });
    const [, rewritten] = await audits("about_page.saved");
    expect(rewritten).toMatchObject({ metadataJson: { version: 3, created: [], changed: ["body"], moved: true } });

    // The facts taken off the site, named by the club, then the new section deleted.
    const hiding = cardsOf(moved).map((card) => (card.id === "facts" ? { id: "facts", titleRo: "Rădăcinile noastre", titleEn: "Our roots" } : card));
    const hidden = await save("ADMIN", 3, hiding);
    expect(hidden.sections.find((section) => section.id === "facts")).toEqual({ kind: "facts", id: "facts", visible: false, title: { ro: "Rădăcinile noastre", en: "Our roots" } });
    expect(aboutSectionsShown(hidden, "ro").some((section) => section.kind === "facts")).toBe(false);
    const [, , third] = await audits("about_page.saved");
    expect(third).toMatchObject({ metadataJson: { version: 4, hidden: ["facts"], changed: ["facts"] } });

    const deleting = cardsOf(hidden).map((card) => (card.id === added.id ? { ...card, remove: "on" } : card));
    const deleted = await save("ADMIN", 4, deleting);
    expect(deleted.sections.map((section) => section.id)).not.toContain(added.id);
    const [, , , fourth] = await audits("about_page.saved");
    expect(fourth).toMatchObject({ metadataJson: { version: 5, deleted: [added.id] } });

    // The same cards again write nothing.
    expect(await save("ADMIN", 5, cardsOf(deleted))).toMatchObject({ version: 5 });
    expect(await audits("about_page.saved")).toHaveLength(4);
  });

  it("refuses a text or a title in one language only, naming the box, and writes nothing; an empty card is nothing (§352)", async () => {
    const loaded = await readAboutPageSettings(db);
    const at = loaded.sections.length;
    const oneLanguage = await refusal(save("ADMIN", 1, [...cardsOf(loaded), newCard("Doar română.", "", { bodyEnBody: "" })]));
    expect(isDomainError(oneLanguage) && oneLanguage.code).toBe("VALIDATION_ERROR");
    expect(isDomainError(oneLanguage) && oneLanguage.fields).toEqual([`about[${at}].bodyEnBody`]);
    const titled = await refusal(save("ADMIN", 1, [...cardsOf(loaded), newCard("Ro.", "En.", { titleRo: "Doar română" })]));
    expect(isDomainError(titled) && titled.fields).toEqual([`about[${at}].titleEn`]);
    const notADocument = await refusal(save("ADMIN", 1, [...cardsOf(loaded), newCard("Ro.", "En.", { bodyEnBody: "{not json" })]));
    expect(isDomainError(notADocument) && notADocument.fields).toEqual([`about[${at}].bodyEnBody`]);
    expect(await db.select().from(platformSettings).where(eq(platformSettings.key, ABOUT_PAGE_SETTING_KEY))).toEqual([]);

    // The spare card left as the screen drew it — the editor's empty document, «Pe site» ticked even — adds nothing.
    const spare = { titleRo: "", titleEn: "", bodyRoBody: JSON.stringify(EMPTY_DOC), bodyEnBody: JSON.stringify(EMPTY_DOC), visible: "on" };
    expect(await save("ADMIN", 1, [...cardsOf(loaded), spare])).toMatchObject({ version: 1 });
    expect(await audits("about_page.saved")).toHaveLength(0);
  });

  it("never deletes the facts, keeps a section the form did not carry, and refuses one no longer on the page", async () => {
    await legacyRow();
    const loaded = await readAboutPageSettings(db);
    const factsAt = loaded.sections.findIndex((section) => section.id === "facts");
    const deleting = cardsOf(loaded).map((card) => (card.id === "facts" ? { ...card, remove: "on" } : card));
    const refused = await refusal(save("ADMIN", 1, deleting));
    expect(isDomainError(refused) && refused.fields).toEqual([`about[${factsAt}].remove`]);

    // Only the facts' card posted, retitled: the club's text keeps its words and its place, after it.
    const saved = await save("ADMIN", 1, [{ id: "facts", titleRo: "Rădăcini", titleEn: "Roots", visible: "on" }]);
    expect(saved.sections.map((section) => section.id)).toEqual(["facts", "body", ...fromFile]);
    expect(saved.sections[1]).toMatchObject({ body: pair("Suntem clubul.", "We are the club.") });

    const gone = await refusal(save("ADMIN", 2, [...cardsOf(saved), { ...newCard("Ro.", "En."), id: "0b6f3c1e-1111-4000-8000-000000000000" }]));
    expect(isDomainError(gone) && gone.code).toBe("NOT_FOUND");
  });

  it("names the page in both languages or neither, the platform's title again when both are emptied (§1071)", async () => {
    const loaded = await readAboutPageSettings(db);
    expect(loaded.title).toEqual({ ro: "", en: "" });
    // The Copywriter writes words: the title among them.
    const named = await saveAboutPage(db, { actor: actor("COPYWRITER"), expectedVersion: 1, rows: cardsOf(loaded), title: { pageTitleRo: "Povestea noastră", pageTitleEn: "Our story" } });
    expect(named).toMatchObject({ version: 2, title: { ro: "Povestea noastră", en: "Our story" } });
    const [audit] = await audits("about_page.saved");
    expect(audit).toMatchObject({ metadataJson: { titled: true, factsToText: false, changed: [] } });
    expect(JSON.stringify(audit!.metadataJson)).not.toMatch(/Povestea|story/);
    // A post without the boxes keeps it, and writes nothing; one language alone is refused, naming the empty box.
    expect(await saveAboutPage(db, { actor: actor("ADMIN"), expectedVersion: 2, rows: cardsOf(named) })).toMatchObject({ version: 2, title: named.title });
    const oneLanguage = await refusal(saveAboutPage(db, { actor: actor("ADMIN"), expectedVersion: 2, rows: cardsOf(named), title: { pageTitleRo: "Povestea noastră", pageTitleEn: "" } }));
    expect(isDomainError(oneLanguage) && oneLanguage.code).toBe("VALIDATION_ERROR");
    expect(isDomainError(oneLanguage) && oneLanguage.fields).toEqual(["pageTitleEn"]);
    // Both emptied: the platform's «Despre noi» again.
    const cleared = await saveAboutPage(db, { actor: actor("ADMIN"), expectedVersion: 2, rows: cardsOf(named), title: { pageTitleRo: "", pageTitleEn: "" } });
    expect(cleared).toMatchObject({ version: 3, title: { ro: "", en: "" } });
  });

  it("turns the facts into a text in their place: the Administrator's, the card off the site; the Copywriter's, a hidden copy (§1071)", async () => {
    const words = pair("Clubul: Exemplu", "The club: Example");
    const asked: string[] = [];
    const factsText = async () => {
      asked.push("asked");
      return words;
    };
    const converting = (cards: Card[]) => cards.map((card) => (card.id === "facts" ? { ...card, toText: "on" } : card));
    // A save that turns nothing into a text never asks for the card's words.
    const loaded = await readAboutPageSettings(db);
    await saveAboutPage(db, { actor: actor("ADMIN"), expectedVersion: 1, rows: cardsOf(loaded), title: { pageTitleRo: "Despre club", pageTitleEn: "About the club" }, factsText });
    expect(asked).toEqual([]);

    // The Copywriter's tick: a copy to write on, hidden, under the card; the card as it was.
    const copied = await saveAboutPage(db, { actor: actor("COPYWRITER"), expectedVersion: 2, rows: converting(cardsOf(await readAboutPageSettings(db))), factsText });
    const at = copied.sections.findIndex((section) => section.id === "facts");
    expect(copied.sections[at]).toEqual({ kind: "facts", id: "facts", visible: true, title: { ro: "", en: "" } });
    const copy = copied.sections[at + 1]!;
    expect(copy).toMatchObject({ kind: "text", visible: false, title: { ro: "Rădăcini", en: "Roots" }, body: words });
    expect(copy.id).toMatch(/^[0-9a-f-]{36}$/);

    // The Administrator's, the card named by the club: the text takes its name and its place on the site, the card off it.
    const cards = converting(cardsOf(copied)).map((card) => (card.id === "facts" ? { ...card, titleRo: "Cine suntem", titleEn: "Who we are" } : card));
    const turned = await saveAboutPage(db, { actor: actor("ADMIN"), expectedVersion: 3, rows: cards, factsText });
    const factsAt = turned.sections.findIndex((section) => section.id === "facts");
    expect(turned.sections[factsAt]).toEqual({ kind: "facts", id: "facts", visible: false, title: { ro: "Cine suntem", en: "Who we are" } });
    const text = turned.sections[factsAt + 1]!;
    expect(text).toMatchObject({ kind: "text", visible: true, title: { ro: "Cine suntem", en: "Who we are" }, body: words });
    expect(turned.sections[factsAt + 2]!.id).toBe(copy.id);
    expect(aboutSectionsShown(turned, "ro").some((section) => section.kind === "facts")).toBe(false);
    expect(aboutSectionsShown(turned, "ro").find((section) => section.id === text.id)).toMatchObject({ kind: "text", title: "Cine suntem" });
    expect(asked).toEqual(["asked", "asked"]);
    const [, , third] = await audits("about_page.saved");
    expect(third).toMatchObject({ metadataJson: { factsToText: true, created: [text.id], shown: [text.id], hidden: ["facts"] } });
    expect(JSON.stringify(third!.metadataJson)).not.toMatch(/Exemplu|Example/);

    // With no words to write, nothing is turned: the save is refused.
    const unread = await refusal(saveAboutPage(db, { actor: actor("ADMIN"), expectedVersion: 4, rows: converting(cardsOf(turned)) }));
    expect(isDomainError(unread) && unread.code).toBe("VALIDATION_ERROR");
    expect((await readAboutPageSettings(db)).version).toBe(4);
  });

  it("takes a section's text again from the club's file at the save, the title as posted; refused where the file has none (§1087)", async () => {
    // The club's own file is what is read: a club whose file tells no steps and no articles has no section to take it into.
    const id = fromFile[0];
    if (!id) return;
    const loaded = await readAboutPageSettings(db);
    const seed = loaded.sections.find((section) => section.id === id)!;
    // The page saved with that section written by hand, as on a site whose club wrote it in the admin, and one of the club's own.
    const byHand = (card: Card): Card =>
      card.id === id ? { ...untick(card), titleRo: "Istoria", titleEn: "History", bodyRoBody: JSON.stringify(doc("Scris de mână.")), bodyEnBody: JSON.stringify(doc("Written by hand.")) } : card;
    const written = await save("COPYWRITER", 1, [...cardsOf(loaded).map(byHand), newCard("Al nostru.", "Ours.")]);
    expect(written.sections.find((section) => section.id === id)).toMatchObject({ body: pair("Scris de mână.", "Written by hand.") });
    const own = written.sections.at(-1)!;

    // Ticked, the file's text in both languages, the title as posted; the card's own boxes are not read, emptied or not.
    const ticked = (cards: Card[], one: string) => cards.map((card) => (card.id === one ? { ...card, fromFile: "on" } : card));
    const emptied = cardsOf(written).map((card) => (card.id === id ? { ...card, bodyRoBody: JSON.stringify(EMPTY_DOC), bodyEnBody: JSON.stringify(EMPTY_DOC) } : card));
    const taken = await save("COPYWRITER", 2, ticked(emptied, id));
    expect(taken.sections.find((section) => section.id === id)).toEqual({ ...seed, title: { ro: "Istoria", en: "History" } });
    expect(taken.sections.find((section) => section.id === own.id)).toMatchObject({ body: pair("Al nostru.", "Ours.") });
    const [, audit] = await audits("about_page.saved");
    expect(audit).toMatchObject({ actorStaffUserId: actor("COPYWRITER").id, metadataJson: { version: 3, fromFile: [id], changed: [id] } });
    expect(JSON.stringify(audit!.metadataJson)).not.toMatch(/Istoria|History|Scris|Written/);

    // Ticked again with nothing new in the file: nothing is written.
    expect(await save("COPYWRITER", 3, ticked(cardsOf(taken), id))).toMatchObject({ version: 3 });

    // A section the club wrote itself has no text in the file: refused, nothing written.
    const refused = await refusal(save("COPYWRITER", 3, ticked(cardsOf(taken), own.id)));
    expect(isDomainError(refused) && refused.code).toBe("VALIDATION_ERROR");
    expect((await readAboutPageSettings(db)).version).toBe(3);
  });

  it("follows the club's file at every read while «Textul vine din fișierul clubului» stays ticked; unticked, the posted words stay (§1102)", async () => {
    const id = fromFile[0];
    if (!id) return;
    // A page saved with «Cronologie» at an older text and ticked to follow, as the release's migration 0236 leaves one.
    const stale = { kind: "text", id, visible: true, title: { ro: "Istoria", en: "History" }, body: pair("Vechi.", "Old."), followsFile: true };
    await db.insert(platformSettings).values({ key: ABOUT_PAGE_SETTING_KEY, value: { status: "PUBLISHED", version: 4, sections: [{ kind: "facts", id: "facts", visible: true }, stale] } });
    const loaded = await readAboutPageSettings(db);
    expect(loaded.sections.find((section) => section.id === id)).toEqual({ ...stale, body: aboutFileText(id) });
    expect(aboutSectionsShown(loaded, "ro").find((section) => section.id === id)).toMatchObject({ body: aboutFileText(id)?.ro });

    // Saved as the screen posts it, the tick on: nothing new, nothing written.
    expect(await save("ADMIN", 4, cardsOf(loaded))).toMatchObject({ version: 4 });
    expect(await audits("about_page.saved")).toHaveLength(0);

    // Unticked and written: the club's words from then on, at every read; the tick's end audited by id, never the words.
    const own = cardsOf(loaded).map((card) => (card.id === id ? { ...untick(card), bodyRoBody: JSON.stringify(doc("Al nostru.")), bodyEnBody: JSON.stringify(doc("Ours.")) } : card));
    expect(await save("ADMIN", 4, own)).toMatchObject({ version: 5 });
    const read = (await readAboutPageSettings(db)).sections.find((section) => section.id === id);
    expect(read).toEqual({ kind: "text", id, visible: true, title: { ro: "Istoria", en: "History" }, body: pair("Al nostru.", "Ours.") });
    expect(read).not.toHaveProperty("followsFile");
    const [audit] = await audits("about_page.saved");
    expect(audit).toMatchObject({ metadataJson: { version: 5, fromFile: [], leftFile: [id], changed: [id] } });
  });

  it("refuses a save against a version another press has moved past (CONFLICT), the newer words kept", async () => {
    const loaded = await readAboutPageSettings(db);
    await save("COPYWRITER", 1, [...cardsOf(loaded), newCard("Suntem clubul.", "We are the club.")]);
    const stale = await refusal(save("ADMIN", 1, [...cardsOf(loaded), newCard("Altceva.", "Else.")]));
    expect(isDomainError(stale) && stale.code).toBe("CONFLICT");
    const kept = await readAboutPageSettings(db);
    expect(kept.sections.filter((section) => section.kind === "text" && !fromFile.includes(section.id))).toMatchObject([{ body: pair("Suntem clubul.", "We are the club.") }]);
  });

  it("lets the Redactor write the words but not cross public view: a new section hidden, «Pe site» ignored, a shown one never deleted (§201)", async () => {
    await legacyRow();
    const loaded = await readAboutPageSettings(db);
    // «Pe site» posted for the new card and taken off the facts: neither is the Redactor's.
    const cards = cardsOf(loaded).map((card) => (card.id === "facts" ? { id: "facts", titleRo: "", titleEn: "" } : card));
    const saved = await save("COPYWRITER", 1, [...cards, newCard("Nou.", "New.", { visible: "on" })]);
    expect(saved.sections.find((section) => section.id === "facts")?.visible).toBe(true);
    expect(saved.sections.at(-1)).toMatchObject({ visible: false, body: pair("Nou.", "New.") });
    const [audit] = await audits("about_page.saved");
    expect(audit).toMatchObject({ metadataJson: { shown: [], hidden: [] } });

    // A hidden section is the Redactor's to delete; one on the site is not.
    const hiddenId = saved.sections.at(-1)!.id;
    const shownDelete = await refusal(save("COPYWRITER", 2, cardsOf(saved).map((card) => (card.id === "body" ? { ...card, remove: "on" } : card))));
    expect(isDomainError(shownDelete) && shownDelete.code).toBe("FORBIDDEN");
    const after = await save("COPYWRITER", 2, cardsOf(saved).map((card) => (card.id === hiddenId ? { ...card, remove: "on" } : card)));
    expect(after.sections.map((section) => section.id)).not.toContain(hiddenId);
  });

  it("keeps a picture in a section from the sweep, names where it is used, and lets it go once no section holds it", async () => {
    const T0 = new Date("2026-12-03T10:00:00Z");
    const daysLater = (days: number) => new Date(T0.getTime() + days * 24 * 60 * 60_000);
    const image = await sharp({ create: { width: 800, height: 600, channels: 3, background: "#3355aa" } }).jpeg().toBuffer();
    const picture = await uploadBodyImage(db, { actorId: actor("ADMIN").id, file: image, originalFilename: "radacini.jpg", now: T0 });
    const withPicture = (alt: string) => JSON.stringify({ type: "doc", content: [{ type: "image", attrs: { src: picture.src, alt, width: 800, height: 600 } }] });
    const loaded = await readAboutPageSettings(db);
    const saved = await saveAboutPage(db, {
      actor: actor("ADMIN"),
      expectedVersion: 1,
      rows: [...cardsOf(loaded), { titleRo: "", titleEn: "", bodyRoBody: withPicture("Primul start"), bodyEnBody: withPicture("The first start") }],
      now: T0,
    });

    expect(await sweepOrphanAssets(db, daysLater(ORPHAN_ASSET_DAYS * 3))).toBe(0);
    const listed = await listMediaAssetsForAdmin(db, "ro");
    expect(listed.find((row) => row.id === picture.assetId)?.references).toEqual([{ kind: "aboutPage", id: ABOUT_PAGE_SETTING_KEY, title: null }]);
    expect(await refusal(deleteMediaAsset(db, { actor: actor("ADMIN"), assetId: picture.assetId }))).toMatchObject({ code: "VALIDATION_ERROR" });

    const without = cardsOf(saved).map((card) => (card.id === saved.sections.at(-1)!.id ? { ...card, remove: "on" } : card));
    await saveAboutPage(db, { actor: actor("ADMIN"), expectedVersion: 2, rows: without });
    await sweepOrphanAssets(db, daysLater(ORPHAN_ASSET_DAYS * 3));
    expect(await sweepOrphanAssets(db, daysLater(ORPHAN_ASSET_DAYS * 5))).toBe(1);
  });

  it("the switch refused to every role below the Administrator, the sections to every role but the copywriter's and the Administrator's (BR-REQ-060-01)", async () => {
    for (const role of ["CONTRIBUTOR", "COPYWRITER", "MODERATOR", "DEV"] as const) {
      const off = await refusal(setAboutPagePublished(db, { actor: actor(role), published: true }));
      expect(isDomainError(off) && off.code, role).toBe("FORBIDDEN");
    }
    for (const role of ["CONTRIBUTOR", "MODERATOR", "DEV"] as const) {
      const words = await refusal(save(role, 1, [newCard("Ro.", "En.")]));
      expect(isDomainError(words) && words.code, role).toBe("FORBIDDEN");
    }
    expect(await readAboutPageSettings(db)).toMatchObject({ status: "DRAFT", version: 1 });
    expect(await db.select().from(auditLogs).where(eq(auditLogs.entityId, ABOUT_PAGE_SETTING_ENTITY_ID))).toEqual([]);
  });
});
