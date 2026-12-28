import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  matchesName,
  runKeyOf,
  runsOf,
  runsOfEvent,
  type SignedDeclarationRow,
  sortDeclarations,
} from "@/modules/signed-declarations/domain/declarations";

/**
 * §1154, BR-REQ-060-01 — «Documente legale» → «Declarații semnate», the pure half: the run a declaration is counted under — a race by its
 * event, a weekly run by its series (§523) —, the runs in the order of their newest signature, the search blind to case and diacritics
 * over the runner's name and the parent's, and the order of the list. And, read from the source, that no identity document is selected.
 */
const EVENT = { id: "race-1", type: "RACE", title: "Crosul de toamnă", seriesTitle: "Crosul de toamnă", startsAt: new Date("2099-11-21T07:00:00.000Z"), timezone: "Europe/Bucharest" };
const MONDAY = { ...EVENT, id: "monday-1", type: "GROUP_RUN", title: "Alergarea de luni", seriesTitle: "Alergarea de luni", startsAt: new Date("2099-12-07T16:30:00.000Z") };
const NEXT_MONDAY = { ...MONDAY, id: "monday-2", seriesTitle: " alergarea  de Luni ", startsAt: new Date("2099-12-14T16:30:00.000Z") };

let serial = 0;
function row(more: Partial<SignedDeclarationRow> = {}): SignedDeclarationRow {
  serial += 1;
  return {
    source: "registration",
    id: `row-${String(serial).padStart(3, "0")}`,
    name: `Alergător ${serial}`,
    guardian: null,
    signedAt: new Date(Date.UTC(2099, 10, 1, 8, serial)),
    documentId: "document-1",
    documentKey: "EVENT_DECLARATION",
    version: 3,
    textHash: null,
    paper: false,
    recordedByName: null,
    status: "CONFIRMED",
    series: false,
    event: EVENT,
    ...more,
  };
}
const signedOnRun = (event: SignedDeclarationRow["event"], more: Partial<SignedDeclarationRow> = {}) =>
  row({ source: "groupRun", status: null, documentKey: "GROUP_RUN_DECLARATION_ASPHALT", series: true, event, ...more });

describe("§1154 the run a declaration is counted under", () => {
  it("is the event for a race, whatever another edition is called, and the series for a weekly run's dates", () => {
    expect(runKeyOf(row())).toBe(runKeyOf(row()));
    // Next year's race under the same title is another race: its declarations are its own.
    expect(runKeyOf(row({ event: { ...EVENT, id: "race-2" } }))).not.toBe(runKeyOf(row()));
    // Case and spacing do not make a different run (§113), and the reader's own title never decides.
    expect(runKeyOf(signedOnRun(NEXT_MONDAY))).toBe(runKeyOf(signedOnRun({ ...MONDAY, title: "The Monday run" })));
    // A date renamed on purpose leaves the line, as it leaves the listing's.
    expect(runKeyOf(signedOnRun({ ...NEXT_MONDAY, seriesTitle: "Alergarea de luni — ediție de Crăciun" }))).not.toBe(runKeyOf(signedOnRun(MONDAY)));
    // With no title to be grouped by, a date is a run of its own.
    expect(runKeyOf(signedOnRun({ ...MONDAY, seriesTitle: null }))).not.toBe(runKeyOf(signedOnRun({ ...NEXT_MONDAY, seriesTitle: null })));
  });

  it("lists the runs by their newest signature, each with all of its rows, a weekly run once", () => {
    const race = row({ signedAt: new Date("2099-11-20T10:00:00.000Z") });
    const first = signedOnRun(MONDAY, { signedAt: new Date("2099-11-01T10:00:00.000Z") });
    const second = signedOnRun(NEXT_MONDAY, { signedAt: new Date("2099-12-14T15:00:00.000Z") });
    const runs = runsOf([first, race, second]);
    expect(runs.map((run) => [run.source, run.newest.id, run.recurring, run.rows.map((entry) => entry.id)])).toEqual([
      ["groupRun", second.id, true, [second.id, first.id]],
      ["registration", race.id, false, [race.id]],
    ]);
    expect(runsOf([])).toEqual([]);
  });

  it("reads as weekly a run signed for the series on one date alone, and as one date a one-off's", () => {
    expect(runsOf([signedOnRun(MONDAY)])[0].recurring).toBe(true);
    expect(runsOf([signedOnRun(MONDAY, { series: false })])[0].recurring).toBe(false);
    // Rows from before one signature covered the series (§523), on two of its dates.
    expect(runsOf([signedOnRun(MONDAY, { series: false }), signedOnRun(NEXT_MONDAY, { series: false })])[0].recurring).toBe(true);
  });

  it("opens the whole run from any of its dates, both kinds of an event that has both, and nothing for an event nobody signed for", () => {
    const runs = runsOf([signedOnRun(MONDAY), signedOnRun(NEXT_MONDAY), row(), row({ event: MONDAY })]);
    expect(runsOfEvent(runs, "monday-2").map((run) => run.rows.length)).toEqual([2]);
    expect(runsOfEvent(runs, "monday-1").map((run) => run.source).sort()).toEqual(["groupRun", "registration"]);
    expect(runsOfEvent(runs, "race-1").map((run) => run.rows.length)).toEqual([1]);
    expect(runsOfEvent(runs, "race-9")).toEqual([]);
  });
});

describe("§1154 the search and the order", () => {
  it("finds a part of the runner's name or of the parent's, blind to case and diacritics; nothing typed is everybody", () => {
    const stefan = row({ name: "Ștefan Tănase", guardian: "Maria Dinu" });
    for (const typed of ["stefan", "TANASE", "ștefan tă", " maria ", "dinu", "", "  "]) expect(matchesName(stefan, typed), typed).toBe(true);
    for (const typed of ["popescu", "tanase stefan"]) expect(matchesName(stefan, typed), typed).toBe(false);
  });

  it("sorts by name and by event as the language does, by the moment signed, both ways; ties by the newest signature", () => {
    const stefan = row({ name: "Ștefan Vlad", event: { ...EVENT, title: "Crosul 10" }, signedAt: new Date("2099-11-03T10:00:00.000Z") });
    const sorin = row({ name: "Sorin Matei", event: { ...EVENT, title: "Crosul 2" }, signedAt: new Date("2099-11-01T10:00:00.000Z") });
    const tudor = row({ name: "Tudor Ene", event: { ...EVENT, title: "Crosul 2" }, signedAt: new Date("2099-11-02T10:00:00.000Z") });
    const names = (sort: "name" | "event" | "signedAt", dir: "asc" | "desc") => sortDeclarations([stefan, sorin, tudor], sort, dir, "ro").map((entry) => entry.name);
    expect(names("name", "asc")).toEqual(["Sorin Matei", "Ștefan Vlad", "Tudor Ene"]);
    expect(names("name", "desc")).toEqual(["Tudor Ene", "Ștefan Vlad", "Sorin Matei"]);
    expect(names("event", "asc")).toEqual(["Tudor Ene", "Sorin Matei", "Ștefan Vlad"]);
    expect(names("event", "desc")).toEqual(["Ștefan Vlad", "Tudor Ene", "Sorin Matei"]);
    expect(names("signedAt", "desc")).toEqual(["Ștefan Vlad", "Tudor Ene", "Sorin Matei"]);
    expect(names("signedAt", "asc")).toEqual(["Sorin Matei", "Tudor Ene", "Ștefan Vlad"]);
  });

  it("puts a weekly run's dates in their own order under one title", () => {
    const later = signedOnRun(NEXT_MONDAY, { signedAt: new Date("2099-11-01T10:00:00.000Z") });
    const sooner = signedOnRun(MONDAY, { signedAt: new Date("2099-11-02T10:00:00.000Z") });
    expect(sortDeclarations([later, sooner], "event", "asc", "ro").map((entry) => entry.event.id)).toEqual(["monday-1", "monday-2"]);
    expect(sortDeclarations([sooner, later], "event", "desc", "ro").map((entry) => entry.event.id)).toEqual(["monday-2", "monday-1"]);
  });
});

describe("§1154 what the page never reads", () => {
  it("selects no identity document, address or IP, and the page names none", () => {
    for (const file of ["src/modules/signed-declarations/declarations.ts", "src/modules/signed-declarations/domain/declarations.ts", "src/app/[locale]/admin/legal/declaratii/page.tsx"]) {
      // The code alone: the comments say why they are not here, and may name them.
      const code = readFileSync(path.join(process.cwd(), file), "utf8")
        .replace(/\/\*[\s\S]*?\*\//g, "")
        .replace(/^\s*\/\/.*$/gm, "");
      expect(code, file).not.toMatch(/idDocument|id_document|IdDocument|\.email\b|\.ip\b|userAgent/);
    }
  });
});
