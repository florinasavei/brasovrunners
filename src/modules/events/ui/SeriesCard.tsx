import DateRangeIcon from "@mui/icons-material/DateRange";
import Box from "@mui/material/Box";
import { FOLD_GLYPH_SX } from "@/shared/ui/disclosure";
import { specialCard } from "@/theme/surfaces";
import type { WeatherReading } from "@/modules/weather/domain/forecast";
import Card from "@mui/material/Card";
import Chip from "@mui/material/Chip";
import Typography from "@mui/material/Typography";
import { getLocale, getTranslations } from "next-intl/server";
import { formatDay } from "@/i18n/dates";
import { getPathname, Link } from "@/i18n/navigation";
import CardDoor from "./CardDoor";
import { CARD_BODY_SX, CARD_BUTTONS_SX, CARD_CHIPS_SX, CARD_DOOR_SX, CARD_FOLD_SX, CARD_TAP_SX, CARD_TITLE_SX, LINE_GAP } from "./card-layout";
import type { Locale } from "@/i18n/routing";
import { DENSITY } from "@/theme/density";
import { riseIn } from "@/theme/motion";
import { editionDifference, usualOf } from "../domain/series";
import type { PublicEvent } from "../repository";
import EventExcerpt from "./EventExcerpt";
import EventFacts from "./EventFacts";
import EventKindChips from "./EventKindChips";
import GlyphChip from "./GlyphChip";
import PartnerChip from "./PartnerChip";
import SeriesDates from "./SeriesDates";
import { RSVP_BOX_ID } from "@/modules/rsvp/rsvp-box";
import { editionNote, recurrenceSentence, repeatTooltip, rhythmLabel } from "./series-sentence";

/** How many dates the card lists before pointing at the month view for the rest. */

/**
 * A repeated event as one card (`DECISIONS.md` §113): the title once, how it recurs, the next
 * occurrence's facts, and the coming dates as links. The same structure as `EventCard` (§366): the
 * title is the link to the next occurrence's page, the place is its map, and every date is its
 * own link. Each link is 44px tall (BR-REQ-041-01 criterion 6), like every other on the listing.
 */
export default async function SeriesCard({
  members,
  index,
  now,
  weather = null,
  titleAs = "h2",
  past = false,
  albumSlug = null,
  offersGoing = false,
  offersDeclaration = false,
}: {
  /** Soonest first; at least two. */
  members: readonly PublicEvent[];
  index: number;
  now: Date;
  /** The forecast at the next date's start (§416) — the date whose facts the card shows; null outside the seven days. */
  weather?: WeatherReading | null;
  /** The title's heading level: `h2` on the listing; a page that puts its own `h2` over the cards passes `h3`. */
  titleAs?: "h2" | "h3";
  /**
   * A series whose dates have all happened, in «Alergări trecute»: the card shows the **last** date
   * («Ultima:») and the fold says «Datele», not the next date and «Următoarele date» — which named the
   * first recon of the series as the next one, two weeks after it (the owner, 2026-10-27).
   */
  past?: boolean;
  /** «Album foto» (§1144): the series has a published album, so the card leads to the «Galerie foto» tab of the date it shows (`EventCard`'s own). */
  albumSlug?: string | null;
  /** «Vin!» (§1094): the date the card shows offers the answer, so the card leads to that date's `#vin` box (`EventCard`'s own). */
  offersGoing?: boolean;
  /** «Semnează declarația» (§1094): the date the card shows draws the signing button now, so the card leads to its signing page. */
  offersDeclaration?: boolean;
}) {
  const t = await getTranslations("Event");
  const locale = (await getLocale()) as Locale;
  // The date whose facts the card shows: the soonest ahead, or — in the past — the latest held.
  const next = past ? members[members.length - 1] : members[0];
  const sentence = await recurrenceSentence(members, next.timezone, locale);
  // The chip says how often, not how many (`rhythmLabel`); every date is shown in the fold — "2
  // more in the calendar" meant nothing to the owner.
  const rhythm = await rhythmLabel(members, next.timezone, locale);
  // The rule behind the word (§486), the same on the one-date card of a repeated event.
  const repeats = await repeatTooltip(members, next.timezone, locale);
  const special = members.some((member) => member.isSpecial);
  const pageOf = (slug: string) => getPathname({ locale, href: { pathname: "/events/[slug]", params: { slug } } });
  // A date unlike the others — cancelled, elsewhere, at another hour — wears its mark (§122).
  const usual = usualOf(members);
  const dates = await Promise.all(
    members.map(async (member) => {
      const difference = editionDifference(member, usual);
      return {
        id: member.id,
        // A date «Înlocuită de …» (§1094) opens the event held in its place: that is where the runner goes instead.
        href: pageOf(difference?.kind === "replaced" ? difference.slug : member.slug),
        // A chip: the short form, formatted here and handed to the island as text (§349, §324).
        label: formatDay(member.startsAt, { locale, timeZone: member.timezone, style: "short" }),
        note: await editionNote(difference),
      };
    }),
  );

  /*
    The same shape as the single-date card, from the same constants (`card-layout.ts`, §366): the
    chips, the title, the rhythm, the summary, the next date's facts and pills, the dates folded,
    the door — each a group's gap from the one before it and nothing else.
  */
  return (
    <Card component="li" variant="outlined" sx={{ ...CARD_TAP_SX, ...(special ? specialCard : {}), ...riseIn(index) }}>
      <Box sx={CARD_BODY_SX}>
        <Box sx={CARD_CHIPS_SX}>
          {/* The type; the surface is a pill with the facts below, said once (§366). */}
          <EventKindChips type={next.type} surface={null} />
          <GlyphChip glyph="repeat" variant="outlined" label={rhythm} tooltip={repeats} srSuffix={repeats} />
          {/* An edition apart on *any* of the dates (§168, §169). A repeated event is one card
              (§113), so the badge the single-event card wears would otherwise be shown nowhere
              for the owner's own case — "some dates can be special events where we overlap
              with, say, Brașov Marathon on the same Wednesday" — and the lift `SPECIAL_FIRST`
              gives the line would have no visible cause. Which date it is, is the mark in the
              folded list below. */}
          {special && <GlyphChip glyph="special" color="secondary" label={t("special")} />}
          {/* The next date's partners (§367) — the date whose facts the card shows below. */}
          <PartnerChip event={next} />
          {next.eventStatus === "CANCELLED" && <Chip size="small" color="error" label={t(next.replacedByTitle ? "replaced" : "cancelled")} />}
        </Box>

        {/* The title in the one style every card's title has (`CARD_TITLE_SX`): the club's blue,
            visited or not, underlined under a pointer or the keyboard — no longer the browser's
            blue-then-purple underlined link beside a black heading (§366). */}
        <Typography variant="h2" component={titleAs} sx={CARD_TITLE_SX}>
          <Link href={{ pathname: "/events/[slug]", params: { slug: next.slug } }}>{next.title}</Link>
        </Typography>

        {/* "În fiecare luni, la 18:30" — the line the card exists for, a line's gap under its title:
            one of the card's two gaps, and exactly as far as the title's link reaches below its
            words, so the line never sits on the part of the link a finger presses (§366). */}
        <Typography variant="body1" sx={{ fontWeight: 500, mt: LINE_GAP }}>
          {sentence}
        </Typography>

        {/* The short description as written, picture and all (§73), three lines of it and no
            address (`CARD_EXCERPT_SX`, §366) — the same excerpt the single-event card renders. */}
        <EventExcerpt place="card" excerptJson={next.excerptJson} excerpt={next.excerpt} />

        {/* The next date's facts: "Următoarea: Luni, 28 sept. 2026 · [clock] 18:30" on one line — the
            label used to be a line of its own above them — then the place, its map link, and the
            pills. A group's gap above them, the density scale's short step on a phone (§480). */}
        <Box sx={{ mt: { xs: DENSITY.gapSm, sm: 1.5 } }}>
          {/* The next date's weather at its start (§416) is the last pill of its route's row, the
              hour's chance of rain after a drop, in the primary colour when rain is likely (§429,
              §677). */}
          <EventFacts event={next} now={now} variant="compact" whenLead={t(past ? "series.lastLabel" : "series.nextLabel")} cardWeather={weather} />
        </Box>

        {/* Every coming date, each a link to its own page — folded (§154; the owner: "these
            date pills take too much space"): the card is the next date and the rhythm, the
            rest is one press away. A native disclosure, 44px, no JavaScript. No margin: the
            summary's own 44 pixels hold the group's gap above its words — and 44 is all they
            are here, without the fold's usual ten pixels of padding on top of them. */}
        <Box component="details" sx={CARD_FOLD_SX}>
          <Typography component="summary" variant="body2" color="text.secondary">
            <DateRangeIcon aria-hidden sx={FOLD_GLYPH_SX} />
            {t(past ? "series.pastDatesCount" : "series.allDatesCount", { count: members.length })}
          </Typography>
          <Box sx={{ pt: 0.5 }}>
            <SeriesDates dates={dates} />
          </Box>
        </Box>

        {/* The door to the page, said in words (§305; the owner: "am nevoie de un buton pe carduri
            pentru 'descrierea completa a evenimentului'"). The title was the only link, and a
            title does not announce that a page exists behind it. A plain anchor — no client
            island, 44px — to the next date's page, which is where the full description, the
            rules and the programme live. */}
        <Box sx={CARD_DOOR_SX}>
          <CardDoor href={pageOf(next.slug)} label={t("series.fullDescription")} />
        </Box>
        {/* «Vin!» and «Semnează declarația» for the date the card shows (§1094), then «Album foto» (§1144), as the single-date card wears them. */}
        {(offersGoing || offersDeclaration || albumSlug) && (
          <Box data-testid="card-buttons" sx={CARD_BUTTONS_SX}>
            {offersGoing && <CardDoor href={`${pageOf(next.slug)}#${RSVP_BOX_ID}`} label={t("rsvp.submit")} glyph="going" button />}
            {offersDeclaration && (
              <CardDoor
                href={getPathname({ locale, href: { pathname: "/events/[slug]/declaration", params: { slug: next.slug } } })}
                label={t("groupRunDeclaration.button")}
                short={t("groupRunDeclaration.buttonShort")}
                glyph="declaration"
                button
              />
            )}
            {albumSlug && <CardDoor href={`${pageOf(next.slug)}#galerie`} label={t("series.photoAlbum")} short={t("series.photoAlbumShort")} glyph="album" button newTabLabel={t("opensInNewTab")} />}
          </Box>
        )}
      </Box>
    </Card>
  );
}
