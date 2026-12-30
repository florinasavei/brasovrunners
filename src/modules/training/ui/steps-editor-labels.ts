import { STEP_KINDS } from "../domain/workout";
import type { TrainingWords } from "../workout-words";
import type { StepsEditorLabels } from "./WorkoutStepsEditor";

/** The steps editor's words, read on the server and handed to the island as strings: the coach's form and a member's own (§1171). */
export function stepsEditorLabels(t: TrainingWords): StepsEditorLabels {
  return {
    kind: t("editor.kind"),
    kinds: Object.fromEntries(STEP_KINDS.map((kind) => [kind, t(`steps.kind.${kind}`)])) as StepsEditorLabels["kinds"],
    amount: t("editor.amount"),
    unit: t("editor.unit"),
    units: { min: t("editor.units.min"), s: t("editor.units.s"), km: "km", m: "m", button: t("editor.units.button") },
    paceFrom: t("editor.paceFrom"),
    paceTo: t("editor.paceTo"),
    paceHelp: t("editor.paceHelp"),
    note: t("editor.note"),
    times: t("editor.times"),
    repeat: t("editor.repeat"),
    addStep: t("editor.addStep"),
    addRepeat: t("editor.addRepeat"),
    up: t("editor.up"),
    down: t("editor.down"),
    remove: t("editor.remove"),
    empty: t("editor.empty"),
    wrong: t("editor.wrong"),
  };
}
