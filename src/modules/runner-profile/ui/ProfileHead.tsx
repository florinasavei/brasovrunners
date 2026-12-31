import Box from "@mui/material/Box";
import Card from "@mui/material/Card";
import Typography from "@mui/material/Typography";
import type { Locale } from "@/i18n/routing";
import { metreWords } from "@/modules/member-races/words";
import { distanceWords, timeWords } from "@/modules/training/workout-words";
import FactTiles, { type Fact } from "@/shared/ui/FactTiles";
import Initials from "@/shared/ui/Initials";
import { CLUB_SHORT_NAME } from "@/theme/brand";
import { heroSurface, softCard } from "@/theme/surfaces";
import { sumOfRaces } from "../domain/history";
import type { ProfileRace } from "../repository";
import type { ProfileWords } from "../words";

/** What some races come to, each figure only where something was written: «326 km», «37 h 12 min», «10.847 m». */
export function sumFacts(races: readonly ProfileRace[], locale: Locale, t: ProfileWords): Fact[] {
  const { metres, seconds, elevationMetres } = sumOfRaces(races);
  return [
    ...(metres > 0 ? [{ label: t("distance"), value: distanceWords(metres, locale) }] : []),
    ...(seconds > 0 ? [{ label: t("time"), value: timeWords(seconds) }] : []),
    ...(elevationMetres > 0 ? [{ label: t("elevation"), value: metreWords(elevationMetres, locale) }] : []),
  ];
}

/** Whose page it is (§1178): their name, and what all their races on it come to. */
export default function ProfileHead({ name, races, locale, t }: { name: string; races: readonly ProfileRace[]; locale: Locale; t: ProfileWords }) {
  return (
    <Card variant="outlined" sx={{ ...softCard, ...heroSurface, p: { xs: 2, sm: 3 } }} data-testid="profile-head">
      <Box sx={{ display: "flex", alignItems: "center", gap: 2 }}>
        <Initials of={name} size="large" />
        <Box sx={{ minWidth: 0 }}>
          <Typography variant="h1" sx={{ fontSize: { xs: "1.5rem", sm: "2.125rem" }, lineHeight: 1.2, overflowWrap: "anywhere" }}>
            {name}
          </Typography>
          <Typography color="text.secondary">{t("runsWith", { short: CLUB_SHORT_NAME })}</Typography>
        </Box>
      </Box>
      {races.length > 0 && (
        <Box sx={{ mt: 2 }}>
          <FactTiles facts={[{ label: t("races"), value: String(races.length) }, ...sumFacts(races, locale, t)]} />
        </Box>
      )}
    </Card>
  );
}
