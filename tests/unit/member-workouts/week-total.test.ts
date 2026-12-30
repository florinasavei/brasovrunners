import { createTranslator } from "next-intl";
import { describe, expect, it } from "vitest";
import { doneOfPlanned, type TrainingWords } from "@/modules/training/workout-words";
import ro from "../../../messages/ro.json";

/** BR-REQ-053-01 (§1162, §1171, §1172) — the one line over a week: what was run of what was planned, and no plan named where there was none. */
describe("the week's kilometres, in one line", () => {
  const t = createTranslator({ locale: "ro", messages: ro as never, namespace: "Training" as never }) as unknown as TrainingWords;
  it.each([
    [0, 0, null],
    [0, 31_200, "31 km în plan"],
    [11_200, 31_200, "11,2 km din 31 km"],
    [5_200, 0, "5,2 km alergați"],
    // The plan done to the metre: rounded to the half kilometre alone it would be 5 km, less than was run of it.
    [5_200, 5_200, "5,2 km din 5,2 km"],
    [15_200, 10_000, "15,2 km alergați · 10 km în plan"],
  ])("%i m run of %i m planned: %s", (done, planned, said) => {
    expect(doneOfPlanned(done, planned, "ro", t)).toBe(said);
  });
});
