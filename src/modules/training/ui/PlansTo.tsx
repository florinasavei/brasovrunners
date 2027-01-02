import EventNoteIcon from "@mui/icons-material/EventNote";
import MuiLink from "@mui/material/Link";
import { type ShownRace, sameRace } from "@/modules/member-races/domain/races";
import type { PlanToRace } from "../plan-race";
import type { TrainingWords } from "../workout-words";

/** From a race to the plans that lead to it (§1199); `of` is the race as each who goes wrote it. Nothing where no plan does. */
export default function PlansTo({ plans, of, t }: { plans: readonly PlanToRace[]; of: readonly Pick<ShownRace, "eventId" | "raceOn" | "name">[]; t: TrainingWords }) {
  return plans
    .filter(({ race }) => of.some((one) => sameRace(one, race)))
    .map(({ id, title, href }) => (
      <MuiLink key={id} href={href} variant="body2" sx={{ display: "inline-flex", alignItems: "center", gap: 0.5, minHeight: 44, overflowWrap: "anywhere" }} data-testid="race-plan">
        <EventNoteIcon aria-hidden="true" sx={{ fontSize: 16 }} />
        {t("race.plan", { plan: title })}
      </MuiLink>
    ));
}
