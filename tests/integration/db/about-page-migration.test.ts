import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { auditMigration } from "../../../scripts/migration-check.mjs";
import { ABOUT_PAGE_SETTING_ENTITY_ID, isMovedAboutAddress, parseAboutPageSettings } from "@/modules/content/about/page-settings";
import { parseStoredMenuOrder } from "@/modules/content/menu/order";

/**
 * Migration `0233_about_page` (§1063), proven on real PostgreSQL (PGlite): the club's custom page «Despre Noi» — Romanian
 * address `despre-noi` — becomes the standard page's row, its text in both languages as stored (the English one in the custom
 * pages' older shape of sections, which the code reads), its state kept, its addresses kept for the redirect; the custom page is
 * archived and no other page is touched; its place in «Ordinea meniului» goes to `about`; one audit row with no actor says so.
 * Run again it changes nothing; a draft moves as a draft with the language it had; with no such page nothing is written; and the
 * file only expands.
 */
const MIGRATIONS = "src/db/migrations";
const TAG = "0233_about_page";

type Journal = { entries: Array<{ idx: number; tag: string; when: number }> };

const ABOUT = "aaaaaaaa-0000-4000-8000-000000000001";
const OTHER = "aaaaaaaa-0000-4000-8000-000000000002";
const DRAFT = "aaaaaaaa-0000-4000-8000-000000000003";
const BODY_RO = { type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text: "Suntem clubul." }] }] };
const BODY_EN_LEGACY = { sections: [{ heading: "Who we are", paragraphs: ["We run together."] }] };

let client: PGlite;
let folder: string;
const sql = readFileSync(`${MIGRATIONS}/${TAG}.sql`, "utf8");

/** The migration's statements, run again by hand: drizzle applies a file once, so a second run is the test's to make. */
async function runAgain(): Promise<void> {
  for (const statement of sql.split("--> statement-breakpoint")) await client.exec(statement);
}

async function aboutRow(): Promise<unknown> {
  const { rows } = await client.query<{ value: unknown }>(`SELECT value FROM platform_settings WHERE key = 'aboutPage'`);
  return rows[0]?.value;
}

async function pageState(id: string): Promise<{ editorial_status: string; version: number } | undefined> {
  const { rows } = await client.query<{ editorial_status: string; version: number }>(`SELECT editorial_status, version FROM pages WHERE id = $1`, [id]);
  return rows[0];
}

async function movedAudits(): Promise<Array<{ actor_staff_user_id: string | null; entity_id: string; metadata_json: Record<string, unknown> }>> {
  const { rows } = await client.query<{ actor_staff_user_id: string | null; entity_id: string; metadata_json: Record<string, unknown> }>(
    `SELECT actor_staff_user_id, entity_id, metadata_json FROM audit_logs WHERE action = 'about_page.moved'`,
  );
  return rows;
}

beforeAll(async () => {
  const journal = JSON.parse(readFileSync(`${MIGRATIONS}/meta/_journal.json`, "utf8")) as Journal;
  const at = journal.entries.findIndex((entry) => entry.tag === TAG);
  expect(at, "the journal lists the migration").toBeGreaterThan(0);
  // It sorts after every migration before it (drizzle applies by `when`).
  expect(journal.entries[at].when).toBeGreaterThan(journal.entries[at - 1].when);

  folder = mkdtempSync(path.join(tmpdir(), "about-page-"));
  cpSync(MIGRATIONS, folder, { recursive: true });
  writeFileSync(path.join(folder, "meta", "_journal.json"), JSON.stringify({ ...journal, entries: journal.entries.slice(0, at) }));

  client = new PGlite();
  const db = drizzle(client);
  await migrate(db, { migrationsFolder: folder });
  // The world before: the club's «Despre Noi», published in both languages, another page, and a stored menu order naming both.
  await client.exec(`
    INSERT INTO pages (id, editorial_status, published_at) VALUES
      ('${ABOUT}', 'PUBLISHED', '2026-10-01T10:00:00Z'),
      ('${OTHER}', 'PUBLISHED', '2026-10-01T10:00:00Z');
    INSERT INTO platform_settings (key, value) VALUES
      ('menuOrder', '["events", "calendar", "page:${ABOUT}", "page:${OTHER}", "contact"]');
  `);
  await client.query(
    `INSERT INTO page_translations (page_id, locale, slug, title, body_json) VALUES
      ($1, 'ro', 'despre-noi', 'Despre Noi', $2), ($1, 'en', 'about-us', 'About us', $3),
      ($4, 'ro', 'parteneri', 'Parteneri', $2), ($4, 'en', 'partners', 'Partners', $2)`,
    [ABOUT, JSON.stringify(BODY_RO), JSON.stringify(BODY_EN_LEGACY), OTHER],
  );
  await migrate(db, { migrationsFolder: MIGRATIONS });
});

afterAll(async () => {
  await client?.close();
  if (folder) rmSync(folder, { recursive: true, force: true });
});

describe("migration 0233_about_page — the club's «Despre Noi» becomes the standard page", () => {
  it("writes the row: the text in both languages as stored, the state kept, «Rădăcini» empty, the addresses kept", async () => {
    expect(await aboutRow()).toEqual({
      status: "PUBLISHED",
      version: 1,
      body: { ro: BODY_RO, en: BODY_EN_LEGACY },
      roots: { ro: { type: "doc", content: [] }, en: { type: "doc", content: [] } },
      movedFrom: { ro: "despre-noi", en: "about-us", pageId: ABOUT },
    });
  });

  it("reads as the page the code draws: the text its first section (§1065), the older shape a document, the old addresses the redirect's", async () => {
    const settings = parseAboutPageSettings(await aboutRow());
    expect(settings.status).toBe("PUBLISHED");
    const [text] = settings.sections;
    expect(text).toMatchObject({ kind: "text", id: "body", visible: true });
    expect(text?.kind === "text" && text.body.ro).toEqual(BODY_RO);
    expect(text?.kind === "text" && text.body.en).toEqual({
      type: "doc",
      content: [
        { type: "heading", attrs: { level: 2 }, content: [{ type: "text", text: "Who we are" }] },
        { type: "paragraph", content: [{ type: "text", text: "We run together." }] },
      ],
    });
    expect(settings.movedFrom).toEqual({ ro: "despre-noi", en: "about-us" });
    expect(isMovedAboutAddress(settings, "ro", "despre-noi")).toBe(true);
    expect(isMovedAboutAddress(settings, "en", "about-us")).toBe(true);
    expect(isMovedAboutAddress(settings, "en", "despre-noi")).toBe(false);
    expect(isMovedAboutAddress(settings, "ro", "parteneri")).toBe(false);
  });

  it("archives the custom page — its text kept — and touches no other page", async () => {
    expect(await pageState(ABOUT)).toEqual({ editorial_status: "ARCHIVED", version: 2 });
    expect(await pageState(OTHER)).toEqual({ editorial_status: "PUBLISHED", version: 1 });
    const { rows } = await client.query<{ count: number }>(`SELECT count(*)::int AS count FROM page_translations WHERE page_id = $1`, [ABOUT]);
    expect(rows[0].count).toBe(2);
  });

  it("gives the page's place in «Ordinea meniului» to `about`, every other entry where it was", async () => {
    const { rows } = await client.query<{ value: unknown }>(`SELECT value FROM platform_settings WHERE key = 'menuOrder'`);
    expect(parseStoredMenuOrder(rows[0].value)).toEqual(["events", "calendar", "about", `page:${OTHER}`, "contact"]);
  });

  it("leaves one audit row with no actor, on the setting, naming the page and its addresses", async () => {
    const audits = await movedAudits();
    expect(audits).toHaveLength(1);
    expect(audits[0]).toEqual({
      actor_staff_user_id: null,
      entity_id: ABOUT_PAGE_SETTING_ENTITY_ID,
      metadata_json: { pageId: ABOUT, from: { ro: "despre-noi", en: "about-us" }, status: "PUBLISHED" },
    });
  });

  it("changes nothing when it runs again", async () => {
    const before = await aboutRow();
    await runAgain();
    expect(await aboutRow()).toEqual(before);
    expect(await pageState(ABOUT)).toEqual({ editorial_status: "ARCHIVED", version: 2 });
    expect(await movedAudits()).toHaveLength(1);
  });

  it("moves a draft as a draft, with the one language it had", async () => {
    // Another world: the old page deleted, a draft «despre-noi» in Romanian only, no row yet.
    await client.exec(`
      DELETE FROM pages WHERE id = '${ABOUT}';
      DELETE FROM platform_settings WHERE key = 'aboutPage';
      DELETE FROM audit_logs WHERE action = 'about_page.moved';
      INSERT INTO pages (id, editorial_status) VALUES ('${DRAFT}', 'DRAFT');
    `);
    await client.query(`INSERT INTO page_translations (page_id, locale, slug, title, body_json) VALUES ($1, 'ro', 'despre-noi', 'Despre Noi', $2)`, [
      DRAFT,
      JSON.stringify(BODY_RO),
    ]);
    await runAgain();
    const settings = parseAboutPageSettings(await aboutRow());
    expect(settings.status).toBe("DRAFT");
    expect(settings.sections[0]).toMatchObject({ id: "body", body: { ro: BODY_RO, en: { type: "doc", content: [] } } });
    expect(settings.movedFrom).toEqual({ ro: "despre-noi", en: null });
    expect(await pageState(DRAFT)).toEqual({ editorial_status: "ARCHIVED", version: 2 });
    expect(await movedAudits()).toHaveLength(1);
  });

  it("writes nothing where no page has that address", async () => {
    await client.exec(`
      DELETE FROM pages WHERE id = '${DRAFT}';
      DELETE FROM platform_settings WHERE key = 'aboutPage';
      DELETE FROM audit_logs WHERE action = 'about_page.moved';
    `);
    await runAgain();
    expect(await aboutRow()).toBeUndefined();
    expect(await movedAudits()).toHaveLength(0);
    expect(await pageState(OTHER)).toEqual({ editorial_status: "PUBLISHED", version: 1 });
  });

  it("only expands: data alone, no table or column changed", () => {
    expect(auditMigration(sql)).toMatchObject({ expands: true, contracts: false });
  });
});
