import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { raceFieldsSchema } from "@/modules/member-races/fields";
import { copyFieldsSchema, dayBox, planFieldsSchema } from "@/modules/training/fields";
import DayFieldIsland from "@/modules/training/ui/DayFieldIsland";
import en from "../../../messages/en.json";
import ro from "../../../messages/ro.json";

/**
 * BR-REQ-041-01 (§1174) — a day in the members' zone is typed day first. A native date box draws it in the browser's order: 4 January
 * was «01/04/2027» in the owner's own browser, the first of April to anybody in Brașov.
 */
describe("a day in the members' zone", () => {
  const drawn = (locale: "ro" | "en", defaultValue = "2027-01-04") =>
    renderToStaticMarkup(createElement(DayFieldIsland, { name: "startsOn", label: "X", defaultValue, help: "Orice zi din ea.", locale, words: { ro, en }[locale].Training.dayBox }));

  it("is shown day first, with its words under it", () => {
    const html = drawn("ro");
    expect(html).toMatch(/<input[^>]*name="startsOn"[^>]*value="04\.01\.2027"|<input[^>]*value="04\.01\.2027"[^>]*name="startsOn"/);
    expect(html).toContain("ZZ.LL.AAAA");
    expect(html).toContain("Orice zi din ea.");
    expect(html).toContain("Luni, 4 ianuarie 2027");
    expect(html).not.toContain('type="date"');
    expect(drawn("en")).toContain("Monday, 4 January 2027");
    // Nothing chosen yet: no words, and the help stays.
    expect(drawn("ro", "")).toContain("Orice zi din ea.");
    expect(drawn("ro", "")).not.toContain("ianuarie");
  });

  it("is read as typed, day first, in every form that asks for one", () => {
    for (const typed of ["04.01.2027", " 4.1.2027 ", "4/1/2027", "04012027", "2027-01-04"]) expect(dayBox.parse(typed), typed).toBe("2027-01-04");
    for (const wrong of ["", "mâine", "04.01", "31.02.2027", "04.01.0027", "04.01.2127"]) expect(dayBox.safeParse(wrong).success, wrong).toBe(false);
    // A plan and its copy start on that week's Monday.
    const plan = { titleRo: "Plan", titleEn: "Plan", descriptionRo: "", descriptionEn: "", weeks: "8" };
    expect(planFieldsSchema.parse({ ...plan, startsOn: "06.01.2027" }).startsOn).toBe("2027-01-04");
    expect(copyFieldsSchema.parse({ startsOn: "10.01.2027" })).toEqual({ startsOn: "2027-01-04" });
    expect(raceFieldsSchema.parse({ name: "Cursa", raceOn: "11.04.2027", goalFinish: false, shown: false, goalShown: false }).raceOn).toBe("2027-04-11");
  });

  it("may be left out, and says a refusal the page hands it, for a form without a recall of its own (§1185)", () => {
    const words = ro.Training.dayBox;
    const box = (props: object) => renderToStaticMarkup(createElement(DayFieldIsland, { name: "date", id: "f-date", label: "X", defaultValue: "", help: "Orice zi.", locale: "ro", words, ...props }));
    expect(box({})).toMatch(/<input[^>]* required=""/);
    expect(box({ required: false })).not.toContain(' required=""');
    const refused = box({ required: false, defaultValue: "31.02.2026", refusal: "Verifică acest câmp." });
    expect(refused).toContain("Verifică acest câmp.");
    expect(refused).toContain('aria-invalid="true"');
    // What was typed is still there to correct.
    expect(refused).toContain('value="31.02.2026"');
  });

  it("no page of the site draws the browser's own date box (§1185)", () => {
    const root = path.resolve(__dirname, "../../..");
    const files = readdirSync(path.join(root, "src"), { recursive: true, encoding: "utf8" }).filter((file) => file.endsWith(".tsx")).map((file) => `src/${file.split(path.sep).join("/")}`);
    expect(files.length).toBeGreaterThan(500);
    const drawn = files.filter((file) => /^\s*type="date"|<(?:input|TextField|RecallField)\b[^>]*\btype="date"/m.test(readFileSync(path.join(root, file), "utf8").replace(/\/\*[\s\S]*?\*\//g, "")));
    // The one that is never seen: it lends its calendar to the typed box's button (§773).
    expect(drawn).toEqual(["src/modules/registrations/ui/BirthDatePicker.tsx"]);
  });
});
