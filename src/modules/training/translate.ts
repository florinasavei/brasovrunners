import type { Database } from "@/db/types";
import { createTranslatorForEnvironment } from "@/infrastructure/translate/translator";
import type { StaffUser } from "@/db/schema/staff-users";
import type { StaffActor } from "@/modules/staff-identity/domain/roles";
import { forgetTranslationCredit, readTranslationCredit } from "@/modules/translate/credit";
import { translateClubTexts } from "@/modules/translate/service";
import { env } from "@/shared/config/env";

/**
 * A coach writes once (§1162): an English box left empty beside a written Romanian one is filled with the site's translation
 * at the save, through the one service every «Tradu» button asks (§464: its throttle, its budget, its audit row). With no
 * translator, or a refusal, the box stays empty and the save's own rule names it (§352): never Romanian on the English page.
 */
export async function fillEnglish<T extends Record<string, unknown>>(
  db: Database<T>,
  actor: Pick<StaffUser, "id" | "role"> & Pick<StaffActor, "permissions">,
  fields: Record<string, string>,
  stems: readonly string[],
  now: Date,
  translator = createTranslatorForEnvironment(env),
): Promise<Record<string, string>> {
  const items = stems
    .filter((stem) => (fields[`${stem}Ro`] ?? "").trim() !== "" && (fields[`${stem}En`] ?? "").trim() === "")
    .map((stem) => ({ field: `${stem}En`, kind: "text" as const, text: fields[`${stem}Ro`] }));
  if (items.length === 0 || !translator) return fields;
  const outcome = await translateClubTexts(db, actor, { items }, {
    translator,
    now,
    credit: async () => {
      const reading = await readTranslationCredit(env);
      return reading.ok ? reading.credit : null;
    },
  });
  if (!outcome.ok) return fields;
  forgetTranslationCredit();
  return { ...fields, ...Object.fromEntries(outcome.items.flatMap((item) => (item.kind === "text" ? [[item.field, item.text]] : []))) };
}
