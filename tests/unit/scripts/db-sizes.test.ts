import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { auditLogs } from "@/db/schema/audit-logs";
import { events } from "@/db/schema/events";
import { readDatabaseSizesFrom } from "@/modules/diagnostics/db-sizes";
import { describeTarget, ENVIRONMENTS, formatSizes, parseEnvironment, resolveUrl } from "../../../scripts/db-sizes.mjs";
import { createTestDatabase, type TestDatabase } from "../../helpers/db";

/**
 * §803 — `yarn db:sizes`: the same queries as `/devs` → «Baza de date», printed as a table. The
 * report is checked on PGlite's real PostgreSQL (the local database is not needed), and the script
 * never prints a connection string. §1141 (BR-REQ-090-07) — the target is `DATABASE_URL_<ENV>`, else the
 * `DATABASE_URL_<ENV>_AZURE` this computer keeps production's address under: a name `db:migrate:env`
 * cannot read, so the sizes are read from here while production is migrated by the gated workflow alone.
 */
const NOW = new Date("2026-10-16T12:00:00.000Z");

describe("yarn db:sizes", () => {
  let db: TestDatabase;
  let close: () => Promise<void>;
  beforeAll(async () => {
    ({ db, close } = await createTestDatabase());
    await db.insert(auditLogs).values([
      { action: "registration.created", entityType: "registration", createdAt: new Date(NOW.getTime() - 86_400_000) },
      { action: "registration.created", entityType: "registration", createdAt: new Date(NOW.getTime() - 40 * 86_400_000) },
    ]);
    await db.insert(events).values({ type: "GROUP_RUN", startsAt: new Date("2025-01-01T09:00:00.000Z"), registrationMode: "INTERNAL" });
  });
  afterAll(async () => close());

  it("prints the size, the largest tables with their split, the growth and the registrations, one table of text", async () => {
    const lines = formatSizes(await readDatabaseSizesFrom(db, NOW));
    const text = lines.join("\n");

    expect(lines[0]).toMatch(/^ {2}size {8}\d+\.\d MB$/);
    expect(text).toContain("The largest tables");
    expect(text).toMatch(/table\s+total MB\s+data MB\s+index MB\s+rows\s+\+30 days/);
    // The audit log has two rows, one of them inside the window: the table line and the growth line agree.
    expect(text).toMatch(/audit_logs\s+\d+\.\d\s+\d+\.\d\s+\d+\.\d\s+2\s+1\b/);
    expect(text).toMatch(/audit_logs\s+2\s+1\s*$/m);
    expect(text).toContain("Growth in the last 30 days");
    expect(text).toContain("Registrations by state (test rows included)");
    expect(text).toContain("(none)");
    expect(text).toContain("'settled'");
    // A line never runs past a terminal's width.
    for (const line of lines) expect(line.length).toBeLessThanOrEqual(100);
  });

  it("resolves the target by its own names, local by default, and refuses what is not an environment", () => {
    expect(ENVIRONMENTS).toEqual(["local", "qa", "production"]);
    expect(parseEnvironment([])).toBe("local");
    expect(parseEnvironment(["--env", "qa"])).toBe("qa");
    expect(parseEnvironment(["--env=production"])).toBe("production");
    expect(parseEnvironment(["--env", "staging"])).toBeNull();
    expect(parseEnvironment(["--env"])).toBeNull();

    const env = { DATABASE_URL: "postgres://a/b", DATABASE_URL_QA: "postgres://qa/db" };
    expect(resolveUrl("local", env)).toBe("postgres://a/b");
    expect(resolveUrl("qa", env)).toBe("postgres://qa/db");
    // Production never falls back to the local URL: no variable, no target.
    expect(resolveUrl("production", env)).toBeNull();
    expect(resolveUrl("local", { DATABASE_URL_LOCAL: "postgres://l/x", DATABASE_URL: "postgres://a/b" })).toBe("postgres://l/x");
  });

  it("reads a deployed database's address from DATABASE_URL_<ENV>_AZURE when the first name is not set (§1141)", () => {
    // Production's address is kept under this name alone (docs/AZURE.md).
    expect(resolveUrl("production", { DATABASE_URL_PRODUCTION_AZURE: "postgres://az-prod/db" })).toBe("postgres://az-prod/db");
    expect(resolveUrl("qa", { DATABASE_URL_QA_AZURE: "postgres://az-qa/db" })).toBe("postgres://az-qa/db");
    // «DATABASE_URL_QA now means the database QA uses»: the first name wins where both are set.
    expect(resolveUrl("qa", { DATABASE_URL_QA: "postgres://qa/db", DATABASE_URL_QA_AZURE: "postgres://az-qa/db" })).toBe("postgres://qa/db");
    // The host before is never a target, one environment never reads another's, and production still never reads the local one.
    expect(resolveUrl("qa", { DATABASE_URL_QA_NEON: "postgres://neon-qa/db", DATABASE_URL_PRODUCTION_AZURE: "postgres://az-prod/db" })).toBeNull();
    expect(resolveUrl("production", { DATABASE_URL: "postgres://a/b", DATABASE_URL_QA_AZURE: "postgres://az-qa/db" })).toBeNull();
    // `local` has no such name: its own, or DATABASE_URL.
    expect(resolveUrl("local", { DATABASE_URL_LOCAL_AZURE: "postgres://x/y" })).toBeNull();
  });

  it("never prints a connection string's password", () => {
    expect(describeTarget("postgres://user:hunter2@ep-example-pooler.eu-central-1.aws.neon.tech/neondb?sslmode=require")).toBe("ep-example-pooler.eu-central-1.aws.neon.tech/neondb");
    expect(describeTarget("not a url")).toBe("an unparseable connection string");
  });

  it("stops with a plain sentence, not a stack, when the target has no connection string", () => {
    const result = spawnSync(process.execPath, ["--import", "tsx", "scripts/db-sizes.mjs", "--env", "production"], {
      cwd: path.resolve(__dirname, "../../.."),
      // All three names blanked: a shell that exports the third would otherwise send this run to that database.
      env: { ...process.env, DATABASE_URL: "", DATABASE_URL_PRODUCTION: "", DATABASE_URL_PRODUCTION_AZURE: "" },
      encoding: "utf8",
      timeout: 60_000,
    });
    expect(result.status).toBe(1);
    expect(result.stderr).toContain('No connection string for "production"');
    // It names the name it reads, and never tells anybody to write the migrator's name into `.env.local` (§1141).
    expect(result.stderr).toContain("DATABASE_URL_PRODUCTION_AZURE");
    expect(result.stderr).not.toMatch(/DATABASE_URL_PRODUCTION(?!_AZURE)/);
    expect(result.stderr).not.toContain("    at ");
  });

  it("answers from the _AZURE name alone: the target, the read-only line, then a dead address's refusal (§1141)", () => {
    // An environment of the test's own making, so nothing of this shell reaches the script, and the one address it can find is a
    // dead one on this computer's own discard port: the connection is refused at once, never waited for. (`TEMP` and `TMP` are
    // for `tsx` on Windows, `NODE_ENV` for the type alone.)
    const result = spawnSync(process.execPath, ["--import", "tsx", "scripts/db-sizes.mjs", "--env", "production"], {
      cwd: path.resolve(__dirname, "../../.."),
      env: {
        NODE_ENV: "test",
        SystemRoot: process.env.SystemRoot,
        TEMP: process.env.TEMP,
        TMP: process.env.TMP,
        DATABASE_URL_PRODUCTION_AZURE: "postgres://nobody@127.0.0.1:9/none",
      },
      encoding: "utf8",
      timeout: 60_000,
    });
    expect(result.status).toBe(1);
    expect(result.stdout).toMatch(/target\s+production/);
    expect(result.stdout).toContain("127.0.0.1:9/none");
    // The sentence before the reading, as a person sees it, and before the failure.
    expect(result.stdout).toContain("Read-only: nothing is written.");
    expect(result.stderr).toContain("db:sizes failed");
    // The address's user is never printed, on either stream.
    expect(result.stdout + result.stderr).not.toContain("nobody");
  });

  it("leaves the migrations where they were: db:migrate:env cannot read the name db:sizes reads (§1141)", () => {
    // QA's name, never production's, in an environment of the test's own making: nothing of this shell reaches the migrator, and the
    // one address it could find is a dead one on this computer's own discard port — were the name ever read, the run would fail to connect.
    // (`NODE_ENV` is there for the type alone: Next's declarations make it a required key of an environment.)
    const result = spawnSync(process.execPath, ["scripts/db-migrate.mjs", "qa"], {
      cwd: path.resolve(__dirname, "../../.."),
      env: { NODE_ENV: "test", SystemRoot: process.env.SystemRoot, DATABASE_URL_QA_AZURE: "postgres://nobody@127.0.0.1:9/none" },
      encoding: "utf8",
      timeout: 60_000,
    });
    expect(result.status).toBe(1);
    expect(result.stderr).toContain('No connection string for "qa"');
    // It stopped before it had a target to print.
    expect(result.stdout).not.toContain("target");
    // And its source names no such variable for any environment: production's address in `.env.local` is one it cannot find.
    expect(readFileSync(path.resolve(__dirname, "../../../scripts/db-migrate.mjs"), "utf8")).not.toContain("_AZURE");
  });

  it("opens every query inside one read-only transaction, and says so without a word of a compute to wake", () => {
    const source = readFileSync(path.resolve(__dirname, "../../../scripts/db-sizes.mjs"), "utf8");
    expect(source).toContain('client.query("BEGIN READ ONLY")');
    expect(source).toContain('client.query("ROLLBACK")');
    expect(source).not.toMatch(/\b(INSERT|UPDATE|DELETE|DROP|TRUNCATE|ALTER)\b/);
    // Both deployed databases are always on since December 2026 (§1141): not a word of a compute to wake. The read-only sentence
    // itself is read from a run of the script, above.
    expect(source).not.toMatch(/Neon compute|0\.25 CU/);
  });
});
