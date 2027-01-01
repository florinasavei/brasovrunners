import Typography from "@mui/material/Typography";
import { getTranslations } from "next-intl/server";
import type { Locale } from "@/i18n/routing";
import { goalWords } from "../words";

/** What its runner wants of a race, in one line on its day (§1188); nothing where they wrote none. */
export default async function GoalLine({ race, locale }: { race: Parameters<typeof goalWords>[0]; locale: Locale }) {
  const goal = goalWords(race, await getTranslations({ locale, namespace: "Races" }));
  return goal ? (
    <Typography variant="body2" sx={{ fontWeight: 600 }} data-testid="training-race-goal">
      {goal}
    </Typography>
  ) : null;
}
