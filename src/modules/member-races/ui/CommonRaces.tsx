import Box from "@mui/material/Box";
import Card from "@mui/material/Card";
import MuiLink from "@mui/material/Link";
import Typography from "@mui/material/Typography";
import { formatCalendarDay, intlLocale } from "@/i18n/dates";
import { getPathname } from "@/i18n/navigation";
import type { Locale } from "@/i18n/routing";
import GlyphChip from "@/modules/events/ui/GlyphChip";
import { monthName } from "@/modules/training/ui/CalendarParts";
import Initials from "@/shared/ui/Initials";
import { SR_ONLY_SX } from "@/shared/ui/sr-only";
import { featuredCard, softCard } from "@/theme/surfaces";
import { type CommonRace, raceAnchor } from "../domain/common";
import type { ShownMemberRace } from "../repository";
import { goalWords, kilometreWords, type RaceWords } from "../words";
import { GoToo, RaceName } from "./RaceLine";

type Race = CommonRace<ShownMemberRace>;

/** The common calendar as a list (§1192): by month, each race once, with who goes and the way to go too. `profiles`: whether a name may lead to its runner's page. */
export default function CommonRaces({ races, profiles, locale, t }: { races: readonly Race[]; profiles: boolean; locale: Locale; t: RaceWords }) {
  const months = Map.groupBy(races, ({ raceOn }) => raceOn.slice(0, 7));
  return (
    <Box sx={{ display: "grid", gridTemplateColumns: "minmax(0, 1fr)", gap: 2 }} data-testid="common-races">
      {[...months].map(([month, held]) => (
        <section key={month} aria-labelledby={`races-of-${month}`}>
          <Typography id={`races-of-${month}`} variant="h3" sx={{ fontSize: "1rem", fontWeight: 700, mb: 0.75 }}>
            {monthName({ year: Number(month.slice(0, 4)), month: Number(month.slice(5)) }, locale)}
          </Typography>
          <Box component="ul" role="list" sx={{ listStyle: "none", p: 0, m: 0, display: "grid", gridTemplateColumns: "minmax(0, 1fr)", gap: 1 }}>
            {held.map((race) => (
              <RaceCard key={race.id} race={race} profiles={profiles} locale={locale} t={t} />
            ))}
          </Box>
        </section>
      ))}
    </Box>
  );
}

function RaceCard({ race, profiles, locale, t }: { race: Race; profiles: boolean; locale: Locale; t: RaceWords }) {
  const facts = [race.place, ...race.lengths.map((metres) => kilometreWords(metres, locale))].filter(Boolean).join(" · ");
  return (
    <Card component="li" id={raceAnchor(race)} variant="outlined" sx={CARD_SX} data-testid="common-race">
      <DayTile day={race.raceOn} mine={race.mine} locale={locale} />
      <Box sx={{ minWidth: 0 }}>
        <RaceName race={race} heading locale={locale} />
        {facts && (
          <Typography variant="body2" color="text.secondary" sx={{ overflowWrap: "anywhere" }}>
            {facts}
          </Typography>
        )}
        {(race.clubId !== null || race.cancelled || race.mine) && (
          <Box sx={{ display: "flex", flexWrap: "wrap", gap: 1, mt: 0.75 }}>
            {race.cancelled && <GlyphChip glyph="cancelled" color="error" label={t("cancelled")} />}
            {race.mine && <GlyphChip glyph="done" color="success" label={t("common.you")} />}
            {race.clubId !== null && <GlyphChip glyph="club" label={t("common.club")} />}
          </Box>
        )}
        {race.people.length > 0 ? (
          <Box component="ul" role="list" aria-label={t("common.goes", { race: race.name })} sx={PEOPLE_SX}>
            {race.people.map((one) => (
              <Person key={one.id} one={one} length={race.lengths.length > 1} profile={profiles ? one.profile : null} locale={locale} t={t} />
            ))}
          </Box>
        ) : (
          <Typography variant="body2" color="text.secondary" sx={{ mt: 0.75 }}>
            {t("common.nobody")}
          </Typography>
        )}
        {race.mine && !race.named && (
          <Typography variant="body2" color="text.secondary" sx={{ mt: 0.5 }}>
            {t("common.unseen")}
          </Typography>
        )}
        {!race.mine && !race.cancelled && (
          <Box sx={{ mt: 1 }}>
            <GoToo query={race.clubId !== null ? { event: race.clubId } : { like: race.id }} race={race.name} t={t} />
          </Box>
        )}
      </Box>
    </Card>
  );
}

/** One who goes: their mark, their name — to their page, where it is open —, their own length where the race has several, their goal where they tick it. */
function Person({ one, length, profile, locale, t }: { one: ShownMemberRace; length: boolean; profile: string | null; locale: Locale; t: RaceWords }) {
  const said = [length && one.metres !== null && kilometreWords(one.metres, locale), goalWords(one, t)].filter(Boolean).join(" · ");
  const words = (
    <>
      <span>{one.personName}</span>
      {said && <small>{said}</small>}
    </>
  );
  return (
    <Box component="li" sx={PERSON_SX}>
      <Initials of={one.personName} size="small" />
      {profile ? (
        <MuiLink variant="body2" underline="none" href={getPathname({ locale, href: { pathname: "/runners/[address]", params: { address: profile } } })}>
          {words}
        </MuiLink>
      ) : (
        <Typography variant="body2" component="div">
          {words}
        </Typography>
      )}
    </Box>
  );
}

/** Name and goal are one thing to press, as tall as a thumb; only the name is underlined, as the links around it are. */
const PERSON_SX = {
  display: "grid",
  gridTemplateColumns: "28px minmax(0, 1fr)",
  columnGap: 1,
  alignItems: "center",
  "& > :last-child": { display: "grid", alignContent: "center", minHeight: 44, minWidth: 0, overflowWrap: "anywhere" },
  "& > a > span": { textDecoration: "underline" },
  "& small": { fontSize: "0.8125rem", color: "text.secondary" },
} as const;

/** The day, large, at the head of its race: the month stands over the list, and a screen reader hears the date whole. */
function DayTile({ day, mine, locale }: { day: string; mine: boolean; locale: Locale }) {
  return (
    <Box component="time" dateTime={day} sx={{ ...TILE_SX, ...(mine ? { bgcolor: "secondary.main", color: "secondary.contrastText" } : { borderColor: "secondary.main" }) }}>
      <Box component="span" sx={SR_ONLY_SX}>
        {formatCalendarDay(day, { locale })}
      </Box>
      <b aria-hidden="true">{Number(day.slice(8))}</b>
      <span aria-hidden="true">{new Intl.DateTimeFormat(intlLocale(locale), { timeZone: "UTC", weekday: "short" }).format(new Date(`${day}T12:00:00Z`))}</span>
    </Box>
  );
}

const CARD_SX = { ...softCard, p: { xs: 1.5, sm: 2 }, display: "grid", gridTemplateColumns: "48px minmax(0, 1fr)", columnGap: 1.5, alignItems: "start", scrollMarginTop: 84, "&:target": { ...featuredCard } } as const;
const PEOPLE_SX = { listStyle: "none", p: 0, m: 0, mt: 0.75, display: "grid", gridTemplateColumns: { xs: "minmax(0, 1fr)", sm: "repeat(2, minmax(0, 1fr))" }, columnGap: 2 } as const;
const TILE_SX = { position: "relative", display: "grid", justifyItems: "center", alignContent: "center", width: 48, height: 52, boxSizing: "border-box", border: 1, borderColor: "transparent", borderRadius: "12px", "& > b": { fontSize: "1.25rem", lineHeight: 1.1 }, "& > span:last-of-type": { fontSize: "0.75rem", lineHeight: 1.2 } } as const;
