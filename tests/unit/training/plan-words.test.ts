import { createTranslator } from "next-intl";
import { describe, expect, it } from "vitest";
import { planLine, raceFactsOf, sendingOfPlan } from "@/modules/training/plan-words";
import type { PlanCard } from "@/modules/training/repository";
import type { TrainingWords } from "@/modules/training/workout-words";
import en from "../../../messages/en.json";
import ro from "../../../messages/ro.json";

/** BR-REQ-060-01 (§1182) — what leaves with a press on «Distribuie» on a training plan: two lines and the plan's own address. */
const PLAN = {
  id: "6f1c2f0e-6a0f-4a57-9a43-3f1f0a1b2c3d",
  titleRo: "Echipa de semimaraton",
  titleEn: "The half marathon team",
  coachName: "Coach Exemplu",
  startsOn: "2027-01-04",
  weeks: 6,
} as unknown as PlanCard;
const words = (locale: "ro" | "en") => createTranslator({ locale, messages: { ro, en }[locale] as never, namespace: "Training" as never }) as unknown as TrainingWords;

describe("§1182 a plan is sent by its link", () => {
  it("says its coach, how long it is and when it begins, then the way in", () => {
    expect(sendingOfPlan(PLAN, "ro", words("ro"), "2026-12-31")).toMatchObject({
      title: "Echipa de semimaraton",
      text: "Echipa de semimaraton\nAntrenor: Coach Exemplu · 6 săptămâni · începe luni, 4 ian. 2027\n\nIntră în plan:",
    });
    expect(sendingOfPlan(PLAN, "en", words("en"), "2026-12-31").text.split("\n").at(-1)).toBe("Join the plan:");
  });

  it("carries the address of the plan's page, in the language it is sent in, and nothing after it", () => {
    for (const [locale, path] of [["ro", "/ro/zona-membri/antrenamente/"], ["en", "/en/"]] as const) {
      const url = new URL(sendingOfPlan(PLAN, locale, words(locale), "2026-12-31").url);
      expect(url.pathname.startsWith(path), url.pathname).toBe(true);
      expect(url.pathname.endsWith(`/${PLAN.id}`), url.pathname).toBe(true);
      expect(url.search).toBe("");
    }
  });

  it("under way, says the week it is in; left without a coach, names nobody", () => {
    expect(planLine(PLAN, "ro", words("ro"), "2027-01-12")).toMatch(/^Antrenor: Coach Exemplu · .*2.*6/);
    expect(planLine({ ...PLAN, coachName: null } as PlanCard, "ro", words("ro"), "2026-12-31")).toBe("6 săptămâni · începe luni, 4 ian. 2027");
  });
});

describe("§1199 the race a plan leads to", () => {
  const facts = (over: Partial<Parameters<typeof raceFactsOf>[0]> = {}, today = "2027-01-02", locale: "ro" | "en" = "ro") => raceFactsOf({ raceOn: "2027-03-07", metres: 21_100, ...over }, { today, position: "inline", locale, t: words(locale) });

  it("says its day, its length and how far off it is; the year where it is another one, and no length where none was written", () => {
    expect(facts()).toEqual(["duminică, 7 mar.", "21,1 km", "peste 64 de zile"]);
    expect(facts({ metres: null }, "2026-12-31")).toEqual(["duminică, 7 mar. 2027", "peste 66 de zile"]);
    expect(facts({}, "2027-01-02", "en")).toHaveLength(3);
  });

  it("run already, it is no days off; off, it says so instead; read by its writer alone, it says that", () => {
    expect(facts({}, "2027-03-08")).toEqual(["duminică, 7 mar.", "21,1 km"]);
    expect(facts({ cancelled: true })).toEqual(["duminică, 7 mar.", "21,1 km", ro.Training.race.cancelled]);
    expect(facts({ alone: true }).at(-1)).toBe(ro.Training.by.ownSeen);
  });
});
