import { createTranslator } from "next-intl";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import type { DayEntry } from "@/modules/member-workouts/entries";
import { Legend, type OnDay } from "@/modules/training/ui/CalendarParts";
import type { TrainingWords } from "@/modules/training/workout-words";
import en from "../../../messages/en.json";
import ro from "../../../messages/ro.json";

vi.mock("@/auth", () => ({ auth: async () => null, signIn: async () => {}, signOut: async () => {} }));
vi.mock("next/navigation", async (original) => ({ ...(await original<typeof import("next/navigation")>()), useRouter: () => ({ push: () => {}, prefetch: () => {} }) }));
const { default: MyCalendar } = await import("@/modules/member-workouts/ui/MyCalendar");

/** BR-REQ-060-01 (§1198) — what the signs of a training calendar mean is said over its days, and of the signs that are on it alone. */
const words = (locale: "ro" | "en") => createTranslator({ locale, messages: (locale === "ro" ? ro : en) as never, namespace: "Training" as never }) as unknown as TrainingWords;
const thing = (kind: OnDay["kind"], state: OnDay["state"], metres = 0, others = false) => ({ kind, state, metres, others });
const legend = (things: Parameters<typeof Legend>[0]["things"], locale: "ro" | "en" = "ro", named?: Parameters<typeof Legend>[0]["words"]) =>
  [...renderToStaticMarkup(Legend({ things, words: named, t: words(locale) }) ?? "").replace(/<style[^>]*>.*?<\/style>/g, "").matchAll(/<li[^>]*>(.*?)<\/li>/g)].map(([, line]) => line.replace(/<[^>]+>/g, "").replace(/\s+/g, " ").trim());

describe("what the signs mean", () => {
  it("names each look there is, in one order, with the kilometres its days show", () => {
    expect(legend([thing("race", "ahead", 21_100), thing("easy", "ahead", 8000), thing("easy", "open", 6000), thing("tempo", "done", 9400)])).toEqual(["km Făcut", "km Fără răspuns", "km De făcut", "Cursă"]);
    expect(legend([thing("easy", "partly", 5000), thing("easy", "skipped", 5000)], "en")).toEqual(["km Half done", "km Skipped"]);
  });

  it("names a kind by its word where a phone shows its glyph alone, once, and not one whose kilometres are there", () => {
    expect(legend([thing("long", "ahead"), thing("long", "ahead"), thing("strength", "done"), thing("easy", "done", 8000)])).toEqual(["km Făcut", "km De făcut", "Alergare lungă", "Sală, forță"]);
  });

  it("calls a race what its page calls it, and somebody else's otherwise", () => {
    expect(legend([thing("race", "ahead"), thing("race", "ahead", 0, true)], "ro", { race: "Ale tale", others: "Celelalte" })).toEqual(["Ale tale", "Celelalte"]);
  });

  it("is not there over a month that holds nothing", () => {
    expect(legend([])).toEqual([]);
  });
});

describe("the month of «Antrenamente»", () => {
  const entry = (day: string, over: Partial<DayEntry>): DayEntry => ({ id: day, day, kind: "easy", title: "Ușor", state: "done", metres: 9400, run: null, sum: null, from: { by: "own", workout: {} as never }, ...over });
  const html = renderToStaticMarkup(
    MyCalendar({ month: { year: 2027, month: 1 }, chosen: "2027-01-02", today: "2027-01-02", entries: [entry("2027-01-01", {}), entry("2027-01-02", { kind: "long", title: "Lungă pe deal", state: "ahead", metres: 0 })], wanted: [], watch: [], locale: "ro", t: words("ro") }),
  );

  it("says it before the days, so a bar at the foot of a phone never hides it", () => {
    expect(html.indexOf('data-testid="day-legend"')).toBeGreaterThan(0);
    expect(html.indexOf('data-testid="day-legend"')).toBeLessThan(html.indexOf("<table"));
  });

  it("tells a mouse over a sign the whole of it", () => {
    expect(html).toContain('title="Ușor · 9,4 km · Făcut"');
    expect(html).toContain('title="Lungă pe deal · De făcut"');
  });
});
