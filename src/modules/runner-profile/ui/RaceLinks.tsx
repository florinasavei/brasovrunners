import EditIcon from "@mui/icons-material/Edit";
import OpenInNewIcon from "@mui/icons-material/OpenInNew";
import Box from "@mui/material/Box";
import MuiLink from "@mui/material/Link";
import type { Locale } from "@/i18n/routing";
import ButtonLink from "@/shared/ui/ButtonLink";
import { glyphSx } from "@/shared/ui/button-glyph";
import type { ProfileRace } from "../repository";
import { type ProfileWords, racePage } from "../words";

type Named = Pick<ProfileRace, "id" | "name" | "slug" | "link">;

/** «Pagina cursei»: the race's own page, or nothing where none was given. */
export function RacePageLink({ race, locale, t }: { race: Named; locale: Locale; t: ProfileWords }) {
  const page = racePage(race, locale);
  if (!page) return null;
  return (
    <MuiLink href={page.href} variant="body2" aria-label={t("racePageNamed", { race: race.name })} {...page.away} sx={{ display: "inline-flex", alignItems: "center", gap: 0.5, minHeight: 44 }}>
      <OpenInNewIcon aria-hidden="true" sx={{ fontSize: 16 }} />
      {t("racePage")}
    </MuiLink>
  );
}

/** The pen in the corner of a card of the page, for its owner alone: to the race's boxes in the zone. The card is what it is placed in. */
export function RacePen({ race, t }: { race: Named; t: ProfileWords }) {
  return (
    <ButtonLink href={{ pathname: "/members-area/races", query: { edit: race.id } }} aria-label={t("changeRaceNamed", { race: race.name })} sx={{ position: "absolute", top: 4, right: 4, minWidth: 44, width: 44, height: 44, p: 0 }}>
      <Box component="span" sx={{ display: "grid", placeContent: "center", width: 34, height: 34, borderRadius: "50%", bgcolor: "background.paper", boxShadow: 2 }}>
        <EditIcon aria-hidden="true" sx={glyphSx("small")} />
      </Box>
    </ButtonLink>
  );
}
