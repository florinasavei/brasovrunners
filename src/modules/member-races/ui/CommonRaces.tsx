import Box from "@mui/material/Box";
import MuiLink from "@mui/material/Link";
import Typography from "@mui/material/Typography";
import { getPathname } from "@/i18n/navigation";
import type { Locale } from "@/i18n/routing";
import GlyphChip from "@/modules/events/ui/GlyphChip";
import type { Pictures } from "@/modules/runner-profile/picture";
import { RacePageLink } from "@/modules/runner-profile/ui/RaceLinks";
import type { ProfileWords } from "@/modules/runner-profile/words";
import type { PlanToRace } from "@/modules/training/plan-race";
import { monthName } from "@/modules/training/ui/CalendarParts";
import PlansTo from "@/modules/training/ui/PlansTo";
import type { TrainingWords } from "@/modules/training/workout-words";
import Initials from "@/shared/ui/Initials";
import { type CommonRace, commonAnchor } from "../domain/common";
import type { ShownMemberRace } from "../repository";
import { goalWords, kilometreWords, type RaceWords } from "../words";
import GoToo from "./GoToo";
import RaceRow, { ROWS_SX } from "./RaceRow";

type Race = CommonRace<ShownMemberRace>;
type With = { /** Whether a name may lead to its runner's page. */ profiles: boolean; /** By person, of those who put one (§1196). */ pictures: Pictures | null; /** The ones that lead to a race (§1199). */ plans: readonly PlanToRace[]; locale: Locale; t: RaceWords; tTraining: TrainingWords; tProfile: ProfileWords };

/** «Cine unde merge» (§1192, amended §1193): by month, each race once, as a line with whoever goes; open, their names and goals, and the way to go too. */
export default function CommonRaces({ races, ...rest }: { races: readonly Race[] } & With) {
  const months = Map.groupBy(races, ({ raceOn }) => raceOn.slice(0, 7));
  return (
    <Box sx={{ display: "grid", gridTemplateColumns: "minmax(0, 1fr)", gap: 1.5 }} data-testid="common-races">
      {[...months].map(([month, held]) => (
        <section key={month} aria-labelledby={`races-of-${month}`}>
          <Typography id={`races-of-${month}`} component="h3" variant="body2" color="text.secondary" sx={{ fontWeight: 700 }}>
            {monthName({ year: Number(month.slice(0, 4)), month: Number(month.slice(5)) }, rest.locale)}
          </Typography>
          <Box component="ul" role="list" sx={ROWS_SX}>
            {held.map((race) => (
              <CommonRow key={race.id} race={race} {...rest} />
            ))}
          </Box>
        </section>
      ))}
    </Box>
  );
}

/** How many of those who go a closed line shows before it counts the rest. */
const FACES = 3;

function CommonRow({ race, profiles, pictures, plans, locale, t, tTraining, tProfile }: { race: Race } & With) {
  const { people } = race;
  return (
    <RaceRow
      at={commonAnchor(race)}
      day={race.raceOn}
      look={race.mine ? "mine" : "others"}
      under="weekday"
      heading="h4"
      name={race.name}
      said={[...race.lengths.map((metres) => kilometreWords(metres, locale)), race.place].filter(Boolean).join(" · ")}
      beside={
        people.length > 0 && (
          <Box component="span" title={people.map(({ personName }) => personName).join(", ")} sx={{ display: "flex", alignItems: "center", "& > div:not(:first-of-type)": { ml: -0.75 } }}>
            {people.slice(0, FACES).map((one) => (
              <Initials key={one.id} of={one.personName} picture={pictures?.get(one.personId)} size="small" />
            ))}
            {people.length > FACES && <small>{`\u00a0+${people.length - FACES}`}</small>}
          </Box>
        )
      }
      locale={locale}
      data-testid="common-race"
    >
      <Box sx={{ display: "flex", flexWrap: "wrap", gap: 1, "&:empty": { display: "none" } }}>
        {race.cancelled && <GlyphChip glyph="cancelled" color="error" label={t("cancelled")} />}
        {race.mine && <GlyphChip glyph="done" color="success" label={t("common.you")} />}
        {race.clubId !== null && <GlyphChip glyph="club" label={t("common.club")} />}
      </Box>
      {people.length > 0 ? (
        <Box component="ul" role="list" aria-label={t("common.goes", { race: race.name })} sx={PEOPLE_SX}>
          {people.map((one) => (
            <Person key={one.id} one={one} at={one.id === race.id ? undefined : commonAnchor(one)} picture={pictures?.get(one.personId)} length={race.lengths.length > 1} profile={profiles ? one.profile : null} locale={locale} t={t} />
          ))}
        </Box>
      ) : (
        <Typography variant="body2" color="text.secondary">
          {t("common.nobody")}
        </Typography>
      )}
      {race.mine && !race.named && (
        <Typography variant="body2" color="text.secondary">
          {t("common.unseen")}
        </Typography>
      )}
      <Box sx={{ display: "flex", flexWrap: "wrap", alignItems: "center", columnGap: 2, rowGap: 0.5, "&:empty": { display: "none" } }}>
        {!race.mine && !race.cancelled && <GoToo query={race.clubId !== null ? { event: race.clubId } : { like: race.id }} race={race.name} t={t} />}
        <RacePageLink race={race} locale={locale} t={tProfile} />
        <PlansTo plans={plans} of={people} t={tTraining} />
      </Box>
    </RaceRow>
  );
}

/** One who goes: their mark, their name — to their page, where it is open —, their own length where the race has several, their goal where they tick it. `at`: a plan may lead to the race as they wrote it (§1199). */
function Person({ one, at, picture, length, profile, locale, t }: { one: ShownMemberRace; at: string | undefined; picture: string | undefined; length: boolean; profile: string | null; locale: Locale; t: RaceWords }) {
  const said = [length && one.metres !== null && kilometreWords(one.metres, locale), goalWords(one, t)].filter(Boolean).join(" · ");
  const words = (
    <>
      <span>{one.personName}</span>
      {said && <small>{said}</small>}
    </>
  );
  return (
    <Box component="li" id={at} sx={PERSON_SX}>
      <Initials of={one.personName} picture={picture} size="small" />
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

const PEOPLE_SX = { listStyle: "none", p: 0, m: 0, display: "grid", gridTemplateColumns: { xs: "minmax(0, 1fr)", sm: "repeat(2, minmax(0, 1fr))" }, columnGap: 2 } as const;
