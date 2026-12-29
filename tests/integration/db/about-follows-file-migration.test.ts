import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { auditMigration } from "../../../scripts/migration-check.mjs";
import { ABOUT_PAGE_SETTING_ENTITY_ID, aboutFileText, parseAboutPageSettings } from "@/modules/content/about/page-settings";

/**
 * Migration `0236_about_follows_file` (§1102), proven on real PostgreSQL (PGlite): a saved «Despre noi» whose «Cronologie»
 * (`origins`) kept the text of an earlier save is marked to follow the club's file — the page then reads the file's text in its
 * place — and its version moves by one, every other section and word as it was; one audit row with no actor names the section
 * by id. Run again it changes nothing; a row with no saved sections, or none called `origins`, is left alone; the file only
 * expands.
 */
const MIGRATIONS = "src/db/migrations";
const TAG = "0236_about_follows_file";

type Journal = { entries: Array<{ idx: number; tag: string; when: number }> };

const doc = (text: string) => ({ type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text }] }] });
const kept = { ro: doc("Scris la o salvare de demult."), en: doc("Written at an old save.") };
const NO_TITLE = { ro: "", en: "" };
const SECTIONS = [
  { kind: "text", id: "body", visible: true, title: NO_TITLE, body: { ro: doc("Suntem clubul."), en: doc("We are the club.") } },
  { kind: "facts", id: "facts", visible: true, title: NO_TITLE },
  { kind: "text", id: "origins", visible: true, title: { ro: "Cronologie", en: "Timeline" }, body: kept },
  { kind: "text", id: "press", visible: false, title: NO_TITLE, body: kept },
];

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

async function followAudits(): Promise<Array<{ actor_staff_user_id: string | null; entity_id: string; metadata_json: Record<string, unknown> }>> {
  const { rows } = await client.query<{ actor_staff_user_id: string | null; entity_id: string; metadata_json: Record<string, unknown> }>(
    `SELECT actor_staff_user_id, entity_id, metadata_json FROM audit_logs WHERE action = 'about_page.follows_file'`,
  );
  return rows;
}

beforeAll(async () => {
  const journal = JSON.parse(readFileSync(`${MIGRATIONS}/meta/_journal.json`, "utf8")) as Journal;
  const at = journal.entries.findIndex((entry) => entry.tag === TAG);
  expect(at, "the journal lists the migration").toBeGreaterThan(0);
  // It sorts after every migration before it (drizzle applies by `when`).
  expect(journal.entries[at].when).toBeGreaterThan(journal.entries[at - 1].when);

  folder = mkdtempSync(path.join(tmpdir(), "about-follows-file-"));
  cpSync(MIGRATIONS, folder, { recursive: true });
  writeFileSync(path.join(folder, "meta", "_journal.json"), JSON.stringify({ ...journal, entries: journal.entries.slice(0, at) }));

  client = new PGlite();
  const db = drizzle(client);
  await migrate(db, { migrationsFolder: folder });
  // The world before: «Despre noi» published at version 7, «Cronologie» and «În presă» at the text of an old save.
  await client.query(`INSERT INTO platform_settings (key, value) VALUES ('aboutPage', $1)`, [JSON.stringify({ status: "PUBLISHED", version: 7, sections: SECTIONS })]);
  await migrate(db, { migrationsFolder: MIGRATIONS });
});

afterAll(async () => {
  await client?.close();
  if (folder) rmSync(folder, { recursive: true, force: true });
});

describe("migration 0236_about_follows_file — «Cronologie» follows the club's file", () => {
  it("marks «Cronologie» to follow and moves the version by one, every other section and word as it was", async () => {
    expect(await aboutRow()).toEqual({ status: "PUBLISHED", version: 8, sections: [SECTIONS[0], SECTIONS[1], { ...SECTIONS[2], followsFile: true }, SECTIONS[3]] });
  });

  it("reads as the page the code draws: «Cronologie» in the club file's words now, «În presă» in its own", async () => {
    const settings = parseAboutPageSettings(await aboutRow());
    const fileText = aboutFileText("origins");
    expect(settings.sections.find((section) => section.id === "origins")).toMatchObject(fileText ? { followsFile: true, body: fileText } : { body: kept });
    const press = settings.sections.find((section) => section.id === "press");
    expect(press).toMatchObject({ body: kept });
    expect(press).not.toHaveProperty("followsFile");
  });

  it("leaves one audit row with no actor, on the setting, naming the section by id and the version", async () => {
    expect(await followAudits()).toEqual([{ actor_staff_user_id: null, entity_id: ABOUT_PAGE_SETTING_ENTITY_ID, metadata_json: { sections: ["origins"], version: 8 } }]);
  });

  it("changes nothing when it runs again", async () => {
    const before = await aboutRow();
    await runAgain();
    expect(await aboutRow()).toEqual(before);
    expect(await followAudits()).toHaveLength(1);
  });

  it("leaves alone a row with no saved sections, or with no «Cronologie»", async () => {
    for (const value of [
      { status: "PUBLISHED", version: 3, body: { ro: doc("Text."), en: doc("Text.") } },
      { status: "DRAFT", version: 2, sections: [SECTIONS[0], SECTIONS[1]] },
    ]) {
      await client.exec(`DELETE FROM platform_settings WHERE key = 'aboutPage'; DELETE FROM audit_logs WHERE action = 'about_page.follows_file';`);
      await client.query(`INSERT INTO platform_settings (key, value) VALUES ('aboutPage', $1)`, [JSON.stringify(value)]);
      await runAgain();
      expect(await aboutRow()).toEqual(value);
      expect(await followAudits()).toHaveLength(0);
    }
  });

  it("only expands: data alone, no table or column changed", () => {
    expect(auditMigration(sql)).toMatchObject({ expands: true, contracts: false });
  });
});
