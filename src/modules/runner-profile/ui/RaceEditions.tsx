import EmojiEventsIcon from "@mui/icons-material/EmojiEvents";
import EventRepeatIcon from "@mui/icons-material/EventRepeat";
import FlagIcon from "@mui/icons-material/Flag";
import Box from "@mui/material/Box";
import Card from "@mui/material/Card";
import Typography from "@mui/material/Typography";
import { intlLocale } from "@/i18n/dates";
import type { Locale } from "@/i18n/routing";
import { kilometreWords, paceOf, resultClock } from "@/modules/member-races/words";
import { FOLD_GLYPH_SX } from "@/shared/ui/disclosure";
import { SR_ONLY_SX } from "@/shared/ui/sr-only";
import { softCard } from "@/theme/surfaces";
import type { Edition, Series } from "../domain/history";
import { type ProfileWords, yearOf } from "../words";

type Raced = { id: string; raceOn: string; metres: number | null; resultSeconds: number | null; paceSeconds: number | null; goalSeconds?: number | null };

const TABLE_SX = {
  width: "100%",
  borderCollapse: "collapse",
  fontVariantNumeric: "tabular-nums",
  "& th, & td": { p: 0, pr: 1, textAlign: "left", verticalAlign: "top", whiteSpace: "nowrap" },
  "& tr > :last-child": { pr: 0, textAlign: "right" },
  "& tbody > tr > *": { py: 0.75, borderTop: 1, borderColor: "divider" },
} as const;

/**
 * «Ediții» (§1193; the owner, 2027-01-01: «vreau să am serii la curse… ca să pot seta "ediții" și să văd cu cât m-am îmbunătățit»): a race run in
 * more years than one, a line for each, the latest first: its day and length, its time — or the one wanted of it, under a flag — with the pace
 * below, and how far it is from the year before. A minus is faster, as on any results sheet; what each sign says is in words too. Three columns
 * and no more: a phone's card holds no fourth.
 */
export default function RaceEditions({ series, locale, t }: { series: readonly Series<Raced>[]; locale: Locale; t: ProfileWords }) {
  const day = new Intl.DateTimeFormat(intlLocale(locale), { timeZone: "UTC", day: "numeric", month: "short" });
  return (
    <Box component="ul" role="list" sx={{ listStyle: "none", p: 0, m: 0, display: "grid", gap: 1.5, gridTemplateColumns: { xs: "minmax(0, 1fr)", md: "repeat(2, minmax(0, 1fr))" } }}>
      {series.map(({ name, editions }) => (
        <Card key={name} component="li" variant="outlined" sx={{ ...softCard, p: { xs: 1.5, sm: 2 } }} data-testid="race-editions">
          <Typography component="h3" sx={{ fontSize: "1.0625rem", fontWeight: 700, lineHeight: 1.3, overflowWrap: "anywhere", mb: 0.5 }}>
            {name}
          </Typography>
          <Box component="table" sx={TABLE_SX}>
            <Box component="caption" sx={SR_ONLY_SX}>
              {t("editions.of", { race: name })}
            </Box>
            <thead>
              <tr>
                {[t("editions.edition"), t("time"), t("editions.difference")].map((head) => (
                  <Typography key={head} component="th" scope="col" variant="caption" color="text.secondary">
                    {head}
                  </Typography>
                ))}
              </tr>
            </thead>
            <tbody>
              {editions.map((edition) => (
                <EditionRow key={edition.race.id} edition={edition} day={day.format(new Date(`${edition.race.raceOn}T12:00:00Z`))} locale={locale} t={t} />
              ))}
            </tbody>
          </Box>
        </Card>
      ))}
    </Box>
  );
}

/** The same on their runner's own page, under its heading; nothing, until a race is run a second year. */
export function ProfileEditions(props: { series: readonly Series<Raced>[]; locale: Locale; t: ProfileWords }) {
  const { series, t } = props;
  if (series.length === 0) return null;
  return (
    <section aria-labelledby="profile-editions" data-testid="profile-editions">
      <Typography id="profile-editions" variant="h2" sx={{ fontSize: "1.25rem", display: "flex", alignItems: "center", gap: 1, mb: 0.5 }}>
        <EventRepeatIcon aria-hidden="true" sx={{ ...FOLD_GLYPH_SX, color: "secondary.main" }} />
        {t("editions.title")}
      </Typography>
      <Typography variant="body2" color="text.secondary" sx={{ mb: 1.5 }}>
        {t("editions.intro")}
      </Typography>
      <RaceEditions {...props} />
    </section>
  );
}

function EditionRow({ edition: { race, by, since, best }, day, locale, t }: { edition: Edition<Raced>; day: string; locale: Locale; t: ProfileWords }) {
  const wanted = race.resultSeconds === null;
  const time = race.resultSeconds ?? race.goalSeconds ?? null;
  const pace = race.paceSeconds ?? (time !== null && race.metres ? (time * 1000) / race.metres : null);
  const against = by === null || since === null ? null : by === 0 ? t("editions.same", { year: since }) : t(by < 0 ? "editions.faster" : "editions.slower", { by: resultClock(Math.abs(by)), year: since });
  return (
    <tr>
      <Box component="th" scope="row" sx={{ fontWeight: 400 }}>
        <Typography component="span" sx={{ display: "block", fontWeight: 700, lineHeight: 1.4 }}>
          {yearOf(race)}
        </Typography>
        <Typography component="span" variant="caption" color="text.secondary" sx={{ display: "block", lineHeight: 1.3 }}>
          {[day, race.metres !== null && kilometreWords(race.metres, locale)].filter(Boolean).join(" · ")}
        </Typography>
      </Box>
      <td>
        {time !== null && (
          <Typography component="span" title={wanted ? t("editions.wanted") : best ? t("editions.best") : undefined} sx={{ display: "inline-flex", alignItems: "center", gap: 0.5, lineHeight: 1.4, fontWeight: 700, color: wanted ? "text.primary" : "primary.main" }}>
            {resultClock(time)}
            {wanted && <FlagIcon aria-hidden="true" sx={{ fontSize: 16, color: "secondary.main" }} />}
            {best && <EmojiEventsIcon aria-hidden="true" sx={{ fontSize: 16, color: "secondary.main" }} />}
            {(wanted || best) && (
              <Box component="span" sx={SR_ONLY_SX}>
                {t(wanted ? "editions.wanted" : "editions.best")}
              </Box>
            )}
          </Typography>
        )}
        {pace !== null && (
          <Typography component="span" variant="caption" color="text.secondary" sx={{ display: "block", lineHeight: 1.3 }}>
            {paceOf(pace)}
          </Typography>
        )}
      </td>
      <td>
        {by !== null && against && (
          <Typography component="span" variant="body2" title={against} sx={{ lineHeight: 1.7, fontWeight: 700, color: by < 0 ? "success.main" : "text.secondary" }}>
            <span aria-hidden="true">{`${by < 0 ? "−" : by > 0 ? "+" : "="}${by === 0 ? "" : resultClock(Math.abs(by))}`}</span>
            <Box component="span" sx={SR_ONLY_SX}>
              {against}
            </Box>
          </Typography>
        )}
      </td>
    </tr>
  );
}
