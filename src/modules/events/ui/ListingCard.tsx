import type { WeatherReading } from "@/modules/weather/domain/forecast";
import type { PublicEvent } from "../repository";
import EventCard from "./EventCard";
import SeriesCard from "./SeriesCard";

export type ListingCardProps = {
  /** The dates of one card, soonest first (`groupSeries`, §113): two or more are a series, one a single event. */
  members: readonly PublicEvent[];
  /** The rise-in order on the page (`theme/motion.ts`). */
  index: number;
  now: Date;
  /** The forecast at the first date's start (§416), the date whose facts the card shows; null outside the seven days. */
  weather?: WeatherReading | null;
  /**
   * Every date of the repeated event a single date belongs to (§486), read off the whole list before
   * any filter (`seriesLookup`): the one-date card then wears the series card's repeat chip.
   */
  seriesDates?: readonly { startsAt: Date }[];
  /** The title's heading level: `h2` on the listing, `h3` under a section's own `h2` (the home page). */
  titleAs?: "h2" | "h3";
  /** «Clasament» (§809): a single date's results are on show, so its card wears the chip (`EventCard`'s `resultsChip`). A series card never does: a series of dates is a run, and runs have no results. */
  resultsChip?: boolean;
  /** «N vin» (§815): how many confirmed they come to a single date the page offers the answer to (`EventCard`'s `comingCount`). A series card never wears it: its dates do. */
  comingCount?: number;
  /** «Album foto» (§1039): the published album of the date the card shows, or of its series (§1144; `EventCard`'s `albumSlug`). */
  albumSlug?: string | null;
  /** «Vin!» (§1094): the card's date — a single date's, or the date a series card shows — offers the answer (`EventCard`'s `offersGoing`). */
  offersGoing?: boolean;
  /** «Semnează declarația» (§1094): that date draws the signing button now (`EventCard`'s `offersDeclaration`). */
  offersDeclaration?: boolean;
};

/**
 * One card of the listing «Alergări», whichever it is: a series is `SeriesCard`, a single date is
 * `EventCard` (§113, §366). The listing's grid and the home page's run sections both draw their
 * cards through it (§726), so what a run looks like is decided in one place and the two pages cannot
 * drift apart. The lead event (`EventCard`'s `featured`, §470) is the listing's own and stays there.
 *
 * A Server Component: rows in, the listing's markup out — no element crosses into a client component (§370).
 */
export default function ListingCard({
  members,
  index,
  now,
  weather = null,
  seriesDates,
  titleAs,
  resultsChip = false,
  comingCount = 0,
  albumSlug = null,
  offersGoing = false,
  offersDeclaration = false,
}: ListingCardProps) {
  return members.length > 1 ? (
    <SeriesCard members={members} index={index} now={now} weather={weather} titleAs={titleAs} albumSlug={albumSlug} offersGoing={offersGoing} offersDeclaration={offersDeclaration} />
  ) : (
    <EventCard
      event={members[0]}
      index={index}
      now={now}
      weather={weather}
      seriesDates={seriesDates}
      titleAs={titleAs}
      resultsChip={resultsChip}
      comingCount={comingCount}
      albumSlug={albumSlug}
      offersGoing={offersGoing}
      offersDeclaration={offersDeclaration}
    />
  );
}
