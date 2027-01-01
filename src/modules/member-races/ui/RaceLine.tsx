import AddIcon from "@mui/icons-material/Add";
import MuiLink from "@mui/material/Link";
import Typography from "@mui/material/Typography";
import { getPathname } from "@/i18n/navigation";
import type { Locale } from "@/i18n/routing";
import ButtonLink from "@/shared/ui/ButtonLink";
import { glyphSx, WITH_GLYPH_SX } from "@/shared/ui/button-glyph";
import { TAP_TARGET } from "@/shared/ui/tap-target";
import type { RaceWords } from "../words";

/** The race's name: a link to the event's page, or to the address a member gave — opened beside the page, trusted with nothing. `heading` under a month's own. */
export function RaceName({ race, heading = false, locale }: { race: { name: string; slug: string | null; link: string | null }; heading?: boolean; locale: Locale }) {
  const href = race.slug ? getPathname({ locale, href: { pathname: "/events/[slug]", params: { slug: race.slug } } }) : race.link;
  return (
    <Typography component={heading ? "h4" : "p"} sx={{ fontWeight: 700, overflowWrap: "anywhere" }}>
      {href ? (
        <MuiLink href={href} color="inherit" sx={{ display: "inline-flex", alignItems: "center", minHeight: 44 }} {...(race.slug ? {} : { target: "_blank", rel: "noopener noreferrer nofollow ugc" })}>
          {race.name}
        </MuiLink>
      ) : (
        race.name
      )}
    </Typography>
  );
}

/** «Merg și eu»: the race's boxes, filled in with what it is. */
export function GoToo({ query, race, t }: { query: Record<string, string>; race: string; t: RaceWords }) {
  return (
    <ButtonLink href={{ pathname: "/members-area/races", query }} variant="outlined" aria-label={t("goTooNamed", { race })} sx={{ ...TAP_TARGET, ...WITH_GLYPH_SX }}>
      <AddIcon aria-hidden="true" sx={glyphSx("medium")} />
      {t("goToo")}
    </ButtonLink>
  );
}
