import { getTranslations } from "next-intl/server";
import DayFieldIsland, { type DayFieldProps } from "./DayFieldIsland";

/**
 * A day in the members' zone (§1174) and on «Spune-ne ceva» (§1185), typed day first with its words under it. A native date box draws the digits in the browser's order:
 * «01/04/2027» for 4 January, on the owner's own browser. `dayBox` (`fields.ts`) and the feedback form's own day (`feedback/domain/branches.ts`) read what it sends.
 */
export default async function DayField(props: DayFieldProps) {
  const t = await getTranslations("Training.dayBox");
  return <DayFieldIsland {...props} words={{ placeholder: t("placeholder"), unreadable: t("unreadable"), picker: t("picker") }} />;
}
