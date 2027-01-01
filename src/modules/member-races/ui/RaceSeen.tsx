import { tickRaceAction } from "@/app/[locale]/members-area/races/actions";
import type { MemberProfile } from "@/db/schema/member-profiles";
import type { Locale } from "@/i18n/routing";
import SavedTick from "@/shared/ui/SavedTick";
import type { ReactNode } from "react";
import type { OwnRace } from "../repository";
import type { RaceWords } from "../words";

export type Readers = MemberProfile["shownTo"];

/** Who sees one of theirs once it is ticked: whoever their page is open to, and of a race ahead the zone's people too, page or none. */
export function seenBy(readers: Readers, ahead: boolean) {
  if (readers === "anyone") return "sees.anyone" as const;
  if (ahead) return "sees.members" as const;
  return readers === "members" ? ("sees.membersOnPage" as const) : ("sees.closed" as const);
}

/**
 * «Publică» of one race of theirs (§1188; the owner: «fiecare cursă trebuie să aleg dacă e publică sau nu»), and who that is as it stands —
 * given `seen`; a list that says it once for all its races gives none.
 */
export function RaceTick({ race, seen, locale, t, children }: { race: Pick<OwnRace, "id" | "shown">; seen?: { ahead: boolean; readers: Readers }; locale: Locale; t: RaceWords; children: ReactNode }) {
  return (
    <SavedTick action={tickRaceAction} fields={{ uiLocale: locale, raceId: race.id, what: "race" }} name="on" on={race.shown} lines={seen && { on: t(seenBy(seen.readers, seen.ahead)), off: t("sees.you") }} words={tickWords(t)} data-testid="race-public">
      {children}
    </SavedTick>
  );
}

/** Its goal's tick, beside it. */
export function GoalTick({ race, locale, t, children }: { race: Pick<OwnRace, "id" | "goalShown">; locale: Locale; t: RaceWords; children: ReactNode }) {
  return (
    <SavedTick action={tickRaceAction} fields={{ uiLocale: locale, raceId: race.id, what: "goal" }} name="on" on={race.goalShown} words={tickWords(t)} data-testid="race-goal-public">
      {children}
    </SavedTick>
  );
}

const tickWords = (t: RaceWords) => ({ saving: t("saving"), unsent: t("tick.unsent"), save: t("tick.save") });
