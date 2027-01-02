import AddIcon from "@mui/icons-material/Add";
import EventAvailableIcon from "@mui/icons-material/EventAvailable";
import GroupIcon from "@mui/icons-material/Group";
import LinkIcon from "@mui/icons-material/Link";
import LockIcon from "@mui/icons-material/Lock";
import OpenInNewIcon from "@mui/icons-material/OpenInNew";
import PublicIcon from "@mui/icons-material/Public";
import Alert from "@mui/material/Alert";
import Box from "@mui/material/Box";
import MuiLink from "@mui/material/Link";
import Typography from "@mui/material/Typography";
import { formatCalendarDay } from "@/i18n/dates";
import { getPathname } from "@/i18n/navigation";
import { isRun, SPORTS, type Sport, STRAVA_APPS_URL, type StravaActivity } from "@/infrastructure/strava/strava-client";
import { AskUs, LINK_SX, LinkCard, LinkFacts, type Press, ToSettings, UnlinkFold, type Words } from "@/modules/member-connections/ui/LinkCard";
import { sameRuns } from "@/modules/member-workouts/domain/pairs";
import { dayHref, type TrainingView, viewQuery } from "@/modules/member-workouts/views";
import { ranWords, type TrainingWords, whenWords } from "@/modules/training/workout-words";
import type { WatchRunRow } from "@/modules/watch/repository";
import { SeeActivity } from "@/modules/watch/ui/WatchRunOnDay";
import CheckboxField from "@/shared/ui/CheckboxField";
import SubmitButton from "@/shared/ui/SubmitButton";
import type { StravaRuns } from "../service";
import { asWorkout, SPORT_GLYPH, sportWord } from "./sports";
import ViewOnStrava from "./ViewOnStrava";

/** How many of each sport stand on the card; a workout finds its own among all (`StravaOnDay`, §1178). */
const SHOWN = 5;

/** The calendar a thing that is not a run can be put in: what it has already, as «day kind», and how the page is looked at. */
export type IntoCalendar = { has: ReadonlySet<string>; today: string; view: TrainingView };

/**
 * «Activitățile tale din Strava» (§1172) on «Antrenamente»: the latest ones, as Strava gives them now, and the way to where the account is
 * linked. Each leads back to Strava by its own words, and a run to the maker of the `watch` that sent the same one (§1189). Whoever does
 * other sports has a tick box for each (§1195; the owner: «să ai filtru pe alergare și trail running by default, dar vreau să îmi văd și alte
 * activități»), and `calendar` takes one of them in. Each stands under its own name with its own latest, the road's runs apart from the
 * trail's (§1198; the owner: «vreau să fie separate, nu combinate»).
 */
export default async function MyStrava({ reading, watch, calendar, mayLink, locale, t }: { reading: Promise<StravaRuns>; watch: readonly WatchRunRow[]; calendar: IntoCalendar | null; mayLink: boolean } & Words) {
  const found = await reading;
  const over = found.state === "none" || found.state === "ended";
  if (over && !mayLink) return null;
  return (
    <LinkCard of="strava" t={t}>
      {found.state === "ended" && (
        <Alert severity="info" sx={{ mb: 1.5 }} data-testid="strava-ended">
          {t("strava.ended")}
        </Alert>
      )}
      {over ? (
        <Typography variant="body2" sx={{ mb: 1 }}>
          {t("strava.offer")}
        </Typography>
      ) : (
        <Linked found={found} watch={watch} calendar={calendar} locale={locale} t={t} />
      )}
      <ToSettings of="strava" linked={!over} locale={locale} t={t} />
    </LinkCard>
  );
}

/**
 * The same account on «Setări» (§1191): linked there and unlinked there. What Strava's policy asks is said before the button — what is read,
 * how, how it ends. Strava itself is asked nothing: whether the account is linked is the site's own word.
 */
export function StravaAccount({ linked, mayLink, link, unlink, locale, t }: { linked: boolean; mayLink: boolean; link: Press; unlink: Press } & Words) {
  if (!linked && !mayLink) return null;
  return (
    <LinkCard of="strava" linked={linked} t={t}>
      {linked ? (
        <>
          <Typography variant="body2">{t("strava.standing")}</Typography>
          <MuiLink href={STRAVA_APPS_URL} target="_blank" rel="noopener noreferrer" variant="body2" sx={LINK_SX}>
            {t("strava.account")}
            <OpenInNewIcon aria-hidden="true" sx={{ fontSize: "1rem" }} />
          </MuiLink>
          <UnlinkFold of="strava" unlink={unlink} locale={locale} t={t} />
        </>
      ) : (
        <Offer link={link} locale={locale} t={t} />
      )}
    </LinkCard>
  );
}

/** The card while Strava is asked. */
export function StravaWaiting({ t }: { t: TrainingWords }) {
  return (
    <LinkCard of="strava" t={t}>
      <Typography variant="body2" color="text.secondary">
        {t("strava.waiting")}
      </Typography>
    </LinkCard>
  );
}

function Offer({ link, locale, t }: { link: Press } & Words) {
  return (
    <>
      <Typography variant="body2" sx={{ mb: 1 }}>
        {t("strava.offer")}
      </Typography>
      <LinkFacts facts={[t("strava.reads"), t("strava.how"), t("strava.ends")]} />
      <Box component="form" action={link}>
        <input type="hidden" name="uiLocale" value={locale} />
        <SubmitButton label={t("strava.link")} pendingLabel={t("strava.linking")} variant="outlined" size="medium">
          <LinkIcon />
        </SubmitButton>
      </Box>
      <AskUs of="strava" locale={locale} t={t} />
    </>
  );
}

function Linked({ found, watch, calendar, locale, t }: { found: Extract<StravaRuns, { state: "runs" | "away" }>; watch: readonly WatchRunRow[]; calendar: IntoCalendar | null } & Words) {
  if (found.state === "away") {
    return (
      <Typography variant="body2" data-testid="strava-away">
        {t("strava.away")}
      </Typography>
    );
  }
  const done = Map.groupBy(found.all, ({ sport }) => sport);
  const shown = SPORTS.flatMap((sport) => ({ sport, latest: done.get(sport)?.slice(0, SHOWN) ?? [] })).filter(({ latest }) => latest.length > 0);
  if (shown.length === 0) {
    return (
      <Typography variant="body2" color="text.secondary">
        {t("strava.empty")}
      </Typography>
    );
  }
  const same = sameRuns(
    found.runs.map(({ url, day, metres }) => ({ id: url, day, metres })),
    watch,
  );
  return (
    <>
      <Box sx={UNTICKED_SX}>
        {shown.length > 1 && <Sports shown={shown} t={t} />}
        {shown.map(({ sport, latest }) => {
          const Glyph = SPORT_GLYPH[sport];
          return (
            <Box key={sport} component="section" aria-labelledby={`strava-${sport}`} sx={{ "& + &": { mt: 2 } }} data-sport={sport} data-testid="strava-sport">
              <Typography id={`strava-${sport}`} component="h3" sx={{ display: "flex", alignItems: "center", gap: 0.75, fontWeight: 700 }}>
                <Glyph aria-hidden="true" sx={{ fontSize: 20, color: "primary.main" }} />
                {sportWord(sport, t)}
              </Typography>
              <Box component="ul" role="list" sx={{ listStyle: "none", p: 0, m: 0 }}>
                {latest.map((one) => (
                  <ActivityRow key={one.url} done={one} there={watch.find(({ id }) => id === same.get(one.url))} calendar={calendar} locale={locale} t={t} />
                ))}
              </Box>
            </Box>
          );
        })}
      </Box>
      <Typography variant="caption" color="text.secondary" sx={{ display: "block", mt: 0.5 }}>
        {[t("when.read", { when: whenWords(found.readAt, locale) }), t("strava.hidden")].join(" ")}
      </Typography>
    </>
  );
}

/** A real tick box for each sport there is, the runs' own ticked at first. The page's style hides what is not ticked: no script, and nothing asked of Strava again. */
function Sports({ shown, t }: { shown: readonly { sport: Sport; latest: readonly StravaActivity[] }[]; t: TrainingWords }) {
  return (
    <Box role="group" aria-label={t("strava.show")} sx={{ display: "flex", flexWrap: "wrap", columnGap: 0.5, mb: 1 }} data-testid="strava-sports">
      {shown.map(({ sport, latest }) => {
        const Glyph = SPORT_GLYPH[sport];
        return (
          <CheckboxField key={sport} name="sport" value={sport} defaultChecked={isRun({ sport }) || !shown.some(isRun)}>
            <Box component="span" sx={{ display: "inline-flex", alignItems: "center", gap: 0.5, fontSize: "0.875rem" }}>
              <Glyph aria-hidden="true" sx={{ fontSize: 18, color: "primary.main" }} />
              {`${sportWord(sport, t)} (${latest.length})`}
            </Box>
          </CheckboxField>
        );
      })}
    </Box>
  );
}

const UNTICKED_SX = Object.fromEntries(SPORTS.map((sport: Sport) => [`&:has([name='sport'][value='${sport}']:not(:checked)) [data-sport='${sport}']`, { display: "none" }]));

/** Who sees one on Strava (§1189; the owner: «și aici trebuie să văd dacă sunt private sau nu»); the word is always there, the glyph beside it. */
const SEEN_GLYPH = { everyone: PublicIcon, followers_only: GroupIcon, only_me: LockIcon } as const;

function ActivityRow({ done, there, calendar, locale, t }: { done: StravaActivity; there: WatchRunRow | undefined; calendar: IntoCalendar | null } & Words) {
  const facts = [ranWords({ ...done, paced: isRun(done) }, locale), done.device].filter(Boolean).join(" · ");
  const SeenGlyph = done.seenBy && SEEN_GLYPH[done.seenBy];
  return (
    <Box component="li" sx={{ py: 0.75, "&:not(:first-of-type)": { borderTop: 1, borderColor: "divider" } }} data-testid="strava-run">
      <Typography variant="body2" sx={{ fontWeight: 600, overflowWrap: "anywhere" }}>
        {formatCalendarDay(done.day, { locale, position: "start" })}
        {done.name && ` · ${done.name}`}
      </Typography>
      {facts && <Typography variant="body2">{facts}</Typography>}
      {done.seenBy && SeenGlyph && (
        <Typography variant="body2" color="text.secondary" sx={{ display: "flex", alignItems: "center", gap: 0.5 }} data-testid="strava-seen">
          <SeenGlyph aria-hidden="true" sx={{ fontSize: "1rem" }} />
          {t(`strava.seen.${done.seenBy}`)}
        </Typography>
      )}
      <Box sx={{ display: "flex", flexWrap: "wrap", alignItems: "center", columnGap: 2.5 }}>
        <ViewOnStrava href={done.url} of={done.name || undefined} />
        {there && <SeeActivity run={there} of={done.name} t={t} />}
        {calendar && !isRun(done) && <ToCalendar done={done} {...calendar} locale={locale} t={t} />}
      </Box>
    </Box>
  );
}

/**
 * Into the calendar with one press (§1195; the owner: «și vreau să-mi pun în calendar și astea de la sală»): the boxes of a new workout on its day, its kind
 * chosen. The day and the kind alone: how long and how far are for its owner to write, since what Strava gives is kept nowhere.
 */
function ToCalendar({ done, has, today, view, locale, t }: { done: StravaActivity } & IntoCalendar & Words) {
  const already = has.has(`${done.day} ${asWorkout(done.sport, t).kind}`);
  const Glyph = already ? EventAvailableIcon : AddIcon;
  const href = already ? dayHref(done.day, today, locale, view) : getPathname({ locale, href: { pathname: "/members-area/training/own", query: { day: done.day, sport: done.sport, ...viewQuery(view) } } });
  const words = t(already ? "strava.there" : "strava.put");
  return (
    <MuiLink href={href} variant="body2" aria-label={done.name ? `${words}: ${done.name}` : undefined} sx={{ ...LINK_SX, fontWeight: 600 }} data-testid={already ? "strava-there" : "strava-put"}>
      <Glyph aria-hidden="true" sx={{ fontSize: 18 }} />
      {words}
    </MuiLink>
  );
}
